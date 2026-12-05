import 'dotenv/config';
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
const url=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.NODE_ENV!=='development'||process.env.ALLOW_WORKSPACE_DB_TESTS!=='yes'||!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Use explicit opt-in and a disposable local development DB');
const {app}=await import('../src/app.js');
const {prisma}=await import('../src/config/database.js');
const {redis}=await import('../src/config/redis.js');
const {authConfig}=await import('../src/config/auth.js');
const api=request(app),base='/api/v1',suffix=randomUUID(),password='WorkspaceTest@1234';
const emails=['owner','member','other','expired','revoked'].map(x=>`ws-${x}-${suffix}@example.test`);
const ids:string[]=[],orgs:string[]=[],tokens:string[]=[];
let org:string,otherOrg:string,ownerMembership:string,memberId:string,team:string;
const req=(method:'get'|'post'|'patch'|'delete',path:string,who=0)=>api[method](base+path).set('Authorization',`Bearer ${tokens[who]}`);
const path=()=>`/organizations/${org}`;
before(async()=>{
 const hash=await bcrypt.hash(password,12);
 for(const email of emails){const u=await prisma.user.create({data:{email,name:'Workspace test',passwordHash:hash}});ids.push(u.id);const r=await api.post(base+'/auth/login').set('Origin',authConfig.origin).send({email,password}).expect(200);tokens.push(r.body.data.accessToken);}
});
after(async()=>{try{await prisma.$transaction(async tx=>{
 const orgWhere={organizationId:{in:orgs}};
 await tx.auditLog.deleteMany({where:orgWhere});await tx.teamMember.deleteMany({where:orgWhere});await tx.team.deleteMany({where:orgWhere});await tx.invitation.deleteMany({where:orgWhere});await tx.membership.deleteMany({where:orgWhere});await tx.organization.deleteMany({where:{id:{in:orgs}}});await tx.user.deleteMany({where:{id:{in:ids}}});
 });}finally{await prisma.$disconnect();redis.disconnect();}});
test('organization creation, owner and audit atomicity, validation, pagination',async()=>{
 const r=await req('post','/organizations').send({name:'Workspace A',slug:`ws-a-${suffix}`}).expect(201);org=r.body.data.organization.id;orgs.push(org);ownerMembership=r.body.data.membershipId;
 const other=await req('post','/organizations',2).send({name:'Workspace B',slug:`ws-b-${suffix}`}).expect(201);otherOrg=other.body.data.organization.id;orgs.push(otherOrg);
 assert.equal(r.body.data.role,'OWNER');assert.equal(await prisma.auditLog.count({where:{organizationId:org,action:'ORGANIZATION_CREATED'}}),1);
 await req('post','/organizations').send({name:'Duplicate',slug:`ws-a-${suffix}`}).expect(409);
 await req('post','/organizations').send({name:'Invalid',slug:'invalid slug',status:'ACTIVE'}).expect(400);
 const list=await req('get','/organizations?page=1&limit=1').expect(200);assert.equal(list.body.meta.total,1);assert.equal(list.body.data[0].organization.id,org);
 await req('patch',path()).send({name:'Updated workspace'}).expect(200);
 await req('get',`/organizations/${otherOrg}`).expect(404);await api.get(base+path()).expect(401);
});
test('invitation hashing, wrong email, duplicate, parallel acceptance and replay',async()=>{
 const r=await req('post',path()+'/invitations').send({email:emails[1].toUpperCase(),role:'MEMBER'}).expect(201);const {token,invitation}=r.body.data;
 const stored=await prisma.invitation.findUniqueOrThrow({where:{id:invitation.id}});assert.equal(stored.tokenHash,createHash('sha256').update(token).digest('hex'));
 await req('post',path()+'/invitations').send({email:emails[1]}).expect(409);
 await req('post','/invitations/accept',2).send({token}).expect(404);
 const results=await Promise.all([req('post','/invitations/accept',1).send({token}),req('post','/invitations/accept',1).send({token})]);assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);memberId=results.find(x=>x.status===201)!.body.data.id;
 const list=await req('get',path()+'/invitations').expect(200);assert.equal(list.body.data[0].tokenHash,undefined);assert.equal(list.body.data[0].status,'ACCEPTED');
 await req('post',path()+'/invitations',1).send({email:emails[2]}).expect(403);
 await req('post',path()+'/invitations').send({email:emails[2],role:'OWNER'}).expect(400);
});
test('expired and revoked invitations cannot be accepted',async()=>{
 const expired=(await req('post',path()+'/invitations').send({email:emails[3]}).expect(201)).body.data;
 await prisma.invitation.update({where:{id:expired.invitation.id},data:{expiresAt:new Date(0)}});
 await req('post','/invitations/accept',3).send({token:expired.token}).expect(409);
 await req('post',path()+'/invitations').send({email:emails[3]}).expect(201);
 const revoked=(await req('post',path()+'/invitations').send({email:emails[4]}).expect(201)).body.data;
 await req('delete',path()+'/invitations/'+revoked.invitation.id).expect(200);await req('post','/invitations/accept',4).send({token:revoked.token}).expect(409);
});
test('RBAC and concurrent last-owner protection',async()=>{
 await req('patch',path(),1).send({name:'Unauthorized'}).expect(403);
 await req('patch',path()+'/members/'+ownerMembership).send({role:'MEMBER'}).expect(409);
 await req('patch',path()+'/members/'+memberId).send({role:'OWNER'}).expect(200);
 const results=await Promise.all([req('patch',path()+'/members/'+ownerMembership).send({role:'MEMBER'}),req('patch',path()+'/members/'+memberId,1).send({role:'MEMBER'})]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 const current=await prisma.membership.findFirstOrThrow({where:{organizationId:org,role:'OWNER',isActive:true}});
 const who=current.id===ownerMembership?0:1;
 await req('patch',path()+'/members/'+(who===0?memberId:ownerMembership),who).send({role:'OWNER'}).expect(200);
 await req('patch',path()+'/members/'+memberId).send({role:'PROJECT_MANAGER'}).expect(200);
});
test('team CRUD, tenant boundaries, membership deduplication and archive',async()=>{
 const r=await req('post',path()+'/teams',1).send({name:'Engineering'}).expect(201);team=r.body.data.id;
 await req('post',path()+'/teams').send({name:'Engineering'}).expect(409);
 await req('patch',path()+'/teams/'+team).send({description:'Updated'}).expect(200);
 const foreign=await prisma.membership.findFirstOrThrow({where:{organizationId:otherOrg}});
 await req('post',path()+'/teams/'+team+'/members').send({membershipId:foreign.id}).expect(404);
 await req('post',path()+'/teams/'+team+'/members').send({membershipId:memberId}).expect(201);
 await req('post',path()+'/teams/'+team+'/members').send({membershipId:memberId}).expect(409);
 await req('get',path()+'/teams/'+team+'/members').expect(200);
 await req('get',`/organizations/${otherOrg}/teams/${team}`,2).expect(404);
 await req('delete',path()+'/teams/'+team+'/members/'+memberId).expect(204);
 await req('post',path()+'/teams/'+team+'/members').send({membershipId:memberId}).expect(201);
 await req('delete',path()+'/teams/'+team).expect(204);await req('get',path()+'/teams/'+team).expect(404);
});
test('deactivation removes links, denies tenant access, and audit permissions',async()=>{
 await req('patch',path()+'/members/'+memberId).send({isActive:false}).expect(200);
 assert.equal(await prisma.teamMember.count({where:{organizationId:org,membershipId:memberId}}),0);
 await req('get',path(),1).expect(404);
 await req('patch',path()+'/members/'+memberId).send({isActive:true,role:'AUDITOR'}).expect(200);
 await req('post',path()+'/teams',1).send({name:'Forbidden'}).expect(403);
 const a=await req('get',path()+'/audit-logs?limit=100',1).expect(200);assert.ok(a.body.data.some((x:{action:string})=>x.action==='MEMBERSHIP_UPDATED'));assert.ok(a.body.data.every((x:{organizationId:string})=>x.organizationId===org));
 await req('get',path()+'/audit-logs',2).expect(404);
});
