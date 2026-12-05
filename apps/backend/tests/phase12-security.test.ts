import 'dotenv/config';
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {randomUUID,createHmac} from 'node:crypto';
import {app} from '../src/app.js';
import {prisma} from '../src/config/database.js';
import {redis} from '../src/config/redis.js';
const u=new URL(process.env.DATABASE_URL||'http://invalid');
if(process.env.ALLOW_PHASE12_TESTS!=='yes'||u.hostname!=='127.0.0.1'||u.port!=='55432'||u.pathname!=='/worksphere_test'||process.env.INTEGRATION_MODE!=='dry-run')throw Error('Phase 12 isolated test environment required');
const origin=process.env.FRONTEND_URL!;const org='8a000000-0000-4000-8000-000000000010';
after(async()=>{await prisma.$disconnect();redis.disconnect();});
test('reject unauthenticated, invalid origin and privilege injection',async()=>{
 assert.equal((await request(app).get(`/api/v1/organizations/${org}/workflows`)).status,401);
 assert.equal((await request(app).post('/api/v1/auth/login').set('Origin','https://invalid.example').send({email:'owner@worksphere.example',password:'wrong'})).status,403);
 assert.equal((await request(app).post('/api/v1/auth/register').set('Origin',origin).send({name:'Invalid role',email:'invalid@example.test',password:'StrongPassword!123',platformRole:'PLATFORM_ADMIN'})).status,400);
});
test('member and foreign tenant cannot create workflows',async()=>{
 for(const [email,expected] of [['member@worksphere.example',403],['other@worksphere.example',404]] as const){
 const login=await request(app).post('/api/v1/auth/login').set('Origin',origin).send({email,password:process.env.SEED_PASSWORD});assert.equal(login.status,200);
 const token=login.body.data.accessToken;
 const r=await request(app).post(`/api/v1/organizations/${org}/workflows`).set('Authorization',`Bearer ${token}`).send({name:'Forbidden test',trigger:'TASK_CREATED',conditions:{},actions:['NOTIFY_ASSIGNEES']});assert.equal(r.status,expected);
 }
});
test('webhook rejects invalid and stale signatures; concurrent valid delivery persists one row',async()=>{
 const id='msg_'+randomUUID();const body=JSON.stringify({type:'email.delivered',data:{email_id:'synthetic'}});const secret=process.env.RESEND_WEBHOOK_SECRET!;
 const send=(stamp:number,valid=true)=>{const sig=createHmac('sha256',Buffer.from(secret.replace(/^whsec_/,''),'base64')).update(`${id}.${stamp}.${body}`).digest('base64');return request(app).post('/api/v1/webhooks/resend').set('Content-Type','application/json').set('svix-id',id).set('svix-timestamp',String(stamp)).set('svix-signature',`v1,${valid?sig:Buffer.alloc(32).toString('base64')}`).send(body);};
 const now=Math.floor(Date.now()/1000);try{assert.equal((await send(now,false)).status,401);assert.equal((await send(now-3600)).status,401);const responses=await Promise.all([send(now),send(now)]);assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(await prisma.webhookEvent.count({where:{provider:'resend',externalId:id}}),1);}finally{await prisma.webhookEvent.deleteMany({where:{provider:'resend',externalId:id,organizationId:org}});}
});
