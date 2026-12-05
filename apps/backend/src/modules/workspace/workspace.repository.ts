import {prisma} from '../../config/database.js';
import type {Prisma} from '../../generated/prisma/client.js';
import type {Page} from './workspace.validation.js';
import {ApiError} from '../../middleware/errors.js';
export type Tx=Prisma.TransactionClient;
export const notFound=()=>new ApiError(404,'NOT_FOUND','Resource not found');
export const memberSelect={id:true,organizationId:true,userId:true,role:true,isActive:true,joinedAt:true,user:{select:{id:true,name:true,email:true,isActive:true}}} as const;
export const invitationSelect={id:true,organizationId:true,email:true,role:true,status:true,expiresAt:true,acceptedAt:true,createdAt:true} as const;
export const pageArgs=(p:Page)=>({skip:(p.page-1)*p.limit,take:p.limit,orderBy:{id:'asc' as const}});
export const pageMeta=(p:Page,total:number)=>({page:p.page,limit:p.limit,total,totalPages:Math.ceil(total/p.limit)});
export const transaction=<T>(fn:(tx:Tx)=>Promise<T>)=>prisma.$transaction(fn,{isolationLevel:'ReadCommitted',timeout:15000});
export async function lockOrg(tx:Tx,id:string){
 const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "organizations" WHERE id=${id}::uuid FOR UPDATE`;
 if(!rows.length) throw notFound();
}
export async function lockUser(tx:Tx,id:string){await tx.$queryRaw`SELECT id FROM "users" WHERE id=${id}::uuid FOR UPDATE`;}
export async function activeSession(tx:Tx,userId:string,familyId:string){
 const session=await tx.refreshToken.findFirst({where:{userId,familyId,revokedAt:null,expiresAt:{gt:new Date()},user:{isActive:true}},select:{id:true}});
 if(!session) throw new ApiError(401,'INVALID_SESSION','Invalid or expired session');
}
export const membership=(tx:Tx,organizationId:string,userId:string)=>tx.membership.findFirst({where:{organizationId,userId,isActive:true,user:{isActive:true},organization:{status:'ACTIVE'}}});
export async function findMember(tx:Tx,organizationId:string,id:string){const m=await tx.membership.findFirst({where:{organizationId,id},select:memberSelect});if(!m)throw notFound();return m;}
export async function findTeam(tx:Tx,organizationId:string,id:string){const t=await tx.team.findFirst({where:{organizationId,id,archivedAt:null}});if(!t)throw notFound();return t;}
export async function findInvitation(tx:Tx,organizationId:string,id:string){const i=await tx.invitation.findFirst({where:{organizationId,id}});if(!i)throw notFound();return i;}
export async function audit(tx:Tx,organizationId:string,actorId:string,requestId:string,action:string,resourceType:string,resourceId:string,metadata?:Prisma.InputJsonObject){
 await tx.auditLog.create({data:{organizationId,actorId,requestId,action,resourceType,resourceId,...(metadata?{metadata}:{})}});
}
export async function listOrganizations(tx:Tx,userId:string,p:Page){const where={userId,isActive:true,organization:{status:'ACTIVE' as const}};return {data:await tx.membership.findMany({where,select:{id:true,role:true,organization:{select:{id:true,name:true,slug:true,description:true,status:true}}},...pageArgs(p)}),meta:pageMeta(p,await tx.membership.count({where}))};}
export async function listMembers(tx:Tx,organizationId:string,p:Page){const where={organizationId};return {data:await tx.membership.findMany({where,select:memberSelect,...pageArgs(p)}),meta:pageMeta(p,await tx.membership.count({where}))};}
export async function listInvitations(tx:Tx,organizationId:string,p:Page){const where={organizationId};return {data:await tx.invitation.findMany({where,select:invitationSelect,...pageArgs(p)}),meta:pageMeta(p,await tx.invitation.count({where}))};}
export async function listTeams(tx:Tx,organizationId:string,p:Page){const where={organizationId,archivedAt:null};return {data:await tx.team.findMany({where,...pageArgs(p)}),meta:pageMeta(p,await tx.team.count({where}))};}
export async function listTeamMembers(tx:Tx,organizationId:string,teamId:string,p:Page){const where={organizationId,teamId};return {data:await tx.teamMember.findMany({where,select:{id:true,teamId:true,membershipId:true,createdAt:true,membership:{select:memberSelect}},...pageArgs(p)}),meta:pageMeta(p,await tx.teamMember.count({where}))};}
export async function listAudit(tx:Tx,organizationId:string,p:Page){const where={organizationId};return {data:await tx.auditLog.findMany({where,skip:(p.page-1)*p.limit,take:p.limit,orderBy:[{createdAt:'desc'},{id:'desc'}]}),meta:pageMeta(p,await tx.auditLog.count({where}))};}
