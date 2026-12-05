import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/database.js';
import { authConfig as c } from '../../config/auth.js';
import { ApiError } from '../../middleware/errors.js';
import { newRefresh,hashRefresh,validRefresh,signAccess } from './auth.tokens.js';
import type { Prisma } from '../../generated/prisma/client.js';
export const publicUser = {id:true,name:true,email:true,platformRole:true,isActive:true,emailVerified:true} as const;
const invalid=()=>new ApiError(401,'INVALID_CREDENTIALS','Invalid email or password');
const invalidSession=()=>new ApiError(401,'INVALID_SESSION','Invalid or expired session');
// Same cost as real password hashes, to reduce account-enumeration timing differences.
const dummyHash=bcrypt.hashSync(randomUUID(),12);
async function lockUser(tx:Prisma.TransactionClient,userId:string) {
  await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${userId}::uuid FOR UPDATE`;
}
async function issue(tx:Prisma.TransactionClient,userId:string,familyId:string,expiresAt:Date) {
  const refreshToken=newRefresh();
  await tx.refreshToken.create({data:{userId,familyId,expiresAt,tokenHash:hashRefresh(refreshToken)}});
  return {refreshToken,accessToken:signAccess(userId,familyId),expiresAt};
}
export async function register(input:{name:string;email:string;password:string}) {
  const passwordHash=await bcrypt.hash(input.password,12);
  try { return await prisma.user.create({data:{name:input.name,email:input.email,passwordHash,platformRole:'USER'},select:publicUser}); }
  catch(e) { if((e as {code?:string}).code==='P2002') throw new ApiError(409,'ACCOUNT_EXISTS','Account cannot be registered with this email'); throw e; }
}
export async function authenticate(input:{email:string;password:string}) {
  const user=await prisma.user.findUnique({where:{email:input.email}});
  const matches=await bcrypt.compare(input.password,user?.passwordHash || dummyHash);
  if(!user || !matches || !user.isActive) throw invalid();
  return prisma.$transaction(async tx=>{
    await lockUser(tx,user.id);
    const current=await tx.user.findUnique({where:{id:user.id}});
    if(!current?.isActive || current.passwordHash!==user.passwordHash) throw invalid();
    const session=await issue(tx,user.id,randomUUID(),new Date(Date.now()+c.refreshMs));
    return session;
  },{isolationLevel:'ReadCommitted'});
}
export async function rotate(raw:unknown) {
  if(!validRefresh(raw)) throw invalidSession();
  const hash=hashRefresh(raw);
  const result=await prisma.$transaction(async tx=>{
    const initial=await tx.refreshToken.findUnique({where:{tokenHash:hash}});
    if(!initial) return null;
    await lockUser(tx,initial.userId);
    const token=await tx.refreshToken.findUnique({where:{tokenHash:hash},include:{user:true}});
    if(!token) return null;
    const now=new Date();
    if(token.revokedAt || !token.user.isActive) {
      await tx.refreshToken.updateMany({where:{userId:token.userId,familyId:token.familyId,revokedAt:null},data:{revokedAt:now}});
      return null; // Commit revocation before returning 401 outside transaction.
    }
    if(token.expiresAt<=now) return null;
    await tx.refreshToken.update({where:{id:token.id},data:{revokedAt:now}});
    return issue(tx,token.userId,token.familyId,token.expiresAt);
  },{isolationLevel:'ReadCommitted'});
  if(!result) throw invalidSession();
  return result;
}
export async function logout(raw:unknown) {
  if(!validRefresh(raw)) return;
  await prisma.$transaction(async tx=>{
    const token=await tx.refreshToken.findUnique({where:{tokenHash:hashRefresh(raw)}});
    if(!token) return;
    await lockUser(tx,token.userId);
    await tx.refreshToken.updateMany({where:{userId:token.userId,familyId:token.familyId,revokedAt:null},data:{revokedAt:new Date()}});
  },{isolationLevel:'ReadCommitted'});
}
