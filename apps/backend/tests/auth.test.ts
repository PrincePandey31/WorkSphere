import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request, { type Response } from 'supertest';
// Explicit opt-in and loopback guard before loading database or app.
const url=new URL(process.env.DATABASE_URL || 'http://invalid');
if(process.env.NODE_ENV!=='development' || process.env.ALLOW_AUTH_DB_TESTS!=='yes' || !['localhost','127.0.0.1'].includes(url.hostname)) throw new Error('Tests require explicit opt-in and local development DB');
const {app}=await import('../src/app.js');
const {prisma}=await import('../src/config/database.js');
const {redis}=await import('../src/config/redis.js');
const {authConfig:c}=await import('../src/config/auth.js');
const api=request(app), base='/api/v1/auth', suffix=randomUUID(), password='TestPassword@1234';
const email=`auth-${suffix}@example.test`, second=`auth-other-${suffix}@example.test`;
const userIds:string[]=[], orgIds:string[]=[];
let ownerId:string, memberId:string, orgA:string,orgB:string, projectA:string,projectB:string,taskB:string;
const post=(path:string)=>api.post(base+path).set('Origin',c.origin);
const cookie=(r:Response)=>{const value=r.headers['set-cookie'];assert.ok(Array.isArray(value));return value[0].split(';')[0];};
const login=async(e=email)=>{const r=await post('/login').send({email:e,password}).expect(200);return {access:r.body.data.accessToken,cookie:cookie(r)};};
const get=(path:string,token:string)=>api.get('/api/v1'+path).set('Authorization',`Bearer ${token}`);
before(async()=>{
  const hash=await bcrypt.hash(password,12);
  const result=await prisma.$transaction(async tx=>{
    const u=await tx.user.create({data:{name:'Auth Owner',email,passwordHash:hash}});
    const v=await tx.user.create({data:{name:'Auth Member',email:second,passwordHash:hash}});
    const a=await tx.organization.create({data:{name:'Auth A',slug:`auth-a-${suffix}`}});
    const b=await tx.organization.create({data:{name:'Auth B',slug:`auth-b-${suffix}`}});
    const ma=await tx.membership.create({data:{userId:u.id,organizationId:a.id,role:'OWNER'}});
    await tx.membership.create({data:{userId:v.id,organizationId:a.id,role:'MEMBER'}});
    const mb=await tx.membership.create({data:{userId:v.id,organizationId:b.id,role:'OWNER'}});
    const pa=await tx.project.create({data:{organizationId:a.id,name:'A',key:'A',createdById:ma.id}});
    const pb=await tx.project.create({data:{organizationId:b.id,name:'B',key:'B',createdById:mb.id}});
    const tb=await tx.task.create({data:{organizationId:b.id,projectId:pb.id,createdById:mb.id,title:'B task'}});
    return {u,v,a,b,pa,pb,tb};
  });
  ownerId=result.u.id;memberId=result.v.id;orgA=result.a.id;orgB=result.b.id;projectA=result.pa.id;projectB=result.pb.id;taskB=result.tb.id;
  userIds.push(ownerId,memberId);orgIds.push(orgA,orgB);
});
after(async()=>{
  try {await prisma.$transaction(async tx=>{
    await tx.task.deleteMany({where:{organizationId:{in:orgIds}}});
    await tx.project.deleteMany({where:{organizationId:{in:orgIds}}});
    await tx.membership.deleteMany({where:{organizationId:{in:orgIds}}});
    await tx.organization.deleteMany({where:{id:{in:orgIds}}});
    await tx.user.deleteMany({where:{OR:[{id:{in:userIds}},{email:`new-${suffix}@example.test`}]}});
  });} finally {await prisma.$disconnect();redis.disconnect();}
});
test('registration, hash, normalization, duplicate and privilege injection',async()=>{
  const e=`new-${suffix}@example.test`;
  const r=await post('/register').send({name:'New User',email:e.toUpperCase(),password}).expect(201);
  assert.equal(r.body.data.email,e);assert.equal(r.body.data.platformRole,'USER');assert.equal(r.body.data.passwordHash,undefined);
  const stored=await prisma.user.findUniqueOrThrow({where:{email:e}});assert.notEqual(stored.passwordHash,password);assert.ok(await bcrypt.compare(password,stored.passwordHash));
  await post('/register').send({name:'New User',email:e,password}).expect(409);
  await post('/register').send({name:'New User',email:e,password,platformRole:'PLATFORM_ADMIN'}).expect(400);
  await post('/register').send({name:'x',email:'bad',password:'short'}).expect(400);
});
test('invalid credentials and missing/tampered token',async()=>{
  await post('/login').send({email,password:'incorrect'}).expect(401);
  await api.get(base+'/me').expect(401);await get('/auth/me','invalid').expect(401);
});
test('login, rotation, replay revokes family and access token',async()=>{
  const a=await login();await get('/auth/me',a.access).expect(200);
  const r=await post('/refresh').set('Cookie',a.cookie).expect(200);const fresh=cookie(r);assert.notEqual(fresh,a.cookie);
  await post('/refresh').set('Cookie',a.cookie).expect(401);
  await get('/auth/me',r.body.data.accessToken).expect(401);
  await post('/refresh').set('Cookie',fresh).expect(401);
});
test('parallel rotation cannot leave an active session after reuse',async()=>{
  const a=await login();const responses=await Promise.all([post('/refresh').set('Cookie',a.cookie),post('/refresh').set('Cookie',a.cookie)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,401]);const winner=responses.find(r=>r.status===200)!;
  await get('/auth/me',winner.body.data.accessToken).expect(401);
});
test('logout revokes access and refresh; untrusted origin rejected',async()=>{
  const a=await login();await api.post(base+'/logout').set('Origin','https://evil.example').set('Cookie',a.cookie).expect(403);
  await get('/auth/me',a.access).expect(200);await post('/logout').set('Cookie',a.cookie).expect(204);
  await get('/auth/me',a.access).expect(401);await post('/refresh').set('Cookie',a.cookie).expect(401);
});
test('tenant and project boundaries, owner permissions, platform role',async()=>{
  const a=await login(), b=await login(second);
  await get(`/organizations/${orgA}/owner-access`,a.access).expect(200);
  await get(`/organizations/${orgA}/owner-access`,b.access).expect(403);
  await get(`/organizations/${orgB}/access`,a.access).expect(404);
  await get(`/organizations/${orgA}/projects/${projectB}`,a.access).expect(404);
  await get(`/organizations/${orgA}/projects/${projectA}/tasks/${taskB}`,a.access).expect(404);
  await get(`/organizations/${orgA}/projects/${projectA}`,b.access).expect(404);
  await get('/platform/access',a.access).expect(403);
  await prisma.membership.updateMany({where:{userId:memberId,organizationId:orgA},data:{isActive:false}});
  await get(`/organizations/${orgA}/access`,b.access).expect(404);
  await prisma.user.update({where:{id:ownerId},data:{isActive:false}});
  await get('/auth/me',a.access).expect(401);
});
