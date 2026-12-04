import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import bcrypt from 'bcryptjs';

const url = process.env.DATABASE_URL;
const password = process.env.SEED_PASSWORD;
if (process.env.NODE_ENV !== 'development' || !url || !password || password.length < 12 || !['localhost','127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('Seed requires local DATABASE_URL, NODE_ENV=development and SEED_PASSWORD of at least 12 characters');
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
// Stable UUIDs make repeated runs safe. Existing rows are not overwritten.
const id = (n: number) => `8a000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function main() {
  const passwordHash = await bcrypt.hash(password!, 12);
  await prisma.$transaction(async tx => {
    const users = [];
    for (const [i, role] of ['admin','owner','manager','member','auditor','other'].entries()) {
      users.push(await tx.user.upsert({ where: {email: `${role}@worksphere.example`}, update: {}, create: {id:id(i+1), name: `Demo ${role}`, email:`${role}@worksphere.example`, passwordHash, emailVerified:true, platformRole: role==='admin'?'PLATFORM_ADMIN':'USER'} }));
    }
    const a = await tx.organization.upsert({where:{slug:'demo-alpha'},update:{},create:{id:id(10),slug:'demo-alpha',name:'Demo Alpha'}});
    const b = await tx.organization.upsert({where:{slug:'demo-beta'},update:{},create:{id:id(11),slug:'demo-beta',name:'Demo Beta'}});
    const roles = ['OWNER','PROJECT_MANAGER','MEMBER','AUDITOR','OWNER'] as const;
    const members = [];
    for (const [i, role] of roles.entries()) {
      const organizationId = i===4?b.id:a.id;
      const userId = users[i+1].id;
      members.push(await tx.membership.upsert({where:{userId_organizationId:{userId,organizationId}},update:{},create:{id:id(20+i),organizationId,userId,role}}));
    }
    for (const [i, org] of [a,b].entries()) {
      const organizationId=org.id;
      const owner=members[i===0?0:4];
      const worker=members[i===0?2:4];
      const team=await tx.team.upsert({where:{organizationId_name:{organizationId,name:'Engineering'}},update:{},create:{id:id(30+i),organizationId,name:'Engineering'}});
      await tx.teamMember.upsert({where:{organizationId_teamId_membershipId:{organizationId,teamId:team.id,membershipId:worker.id}},update:{},create:{organizationId,teamId:team.id,membershipId:worker.id}});
      const project=await tx.project.upsert({where:{organizationId_key:{organizationId,key:'DEMO'}},update:{},create:{id:id(40+i),organizationId,key:'DEMO',name:'Demo project',createdById:owner.id,status:'ACTIVE'}});
      for (const member of i===0?[members[0],members[1],worker]:[owner]) {
        await tx.projectMember.upsert({where:{organizationId_projectId_membershipId:{organizationId,projectId:project.id,membershipId:member.id}},update:{},create:{organizationId,projectId:project.id,membershipId:member.id}});
      }
      const milestone=await tx.milestone.upsert({where:{id:id(50+i)},update:{},create:{id:id(50+i),organizationId,projectId:project.id,name:'First release',dueAt:new Date('2030-01-15T00:00:00Z')}});
      const task=await tx.task.upsert({where:{id:id(60+i)},update:{},create:{id:id(60+i),organizationId,projectId:project.id,milestoneId:milestone.id,createdById:owner.id,title:'Implement login',dueAt:new Date('2030-01-10T00:00:00Z')}});
      await tx.task.upsert({where:{id:id(70+i)},update:{},create:{id:id(70+i),organizationId,projectId:project.id,parentId:task.id,createdById:owner.id,title:'Write login tests'}});
      await tx.taskAssignee.upsert({where:{organizationId_taskId_membershipId:{organizationId,taskId:task.id,membershipId:worker.id}},update:{},create:{organizationId,taskId:task.id,membershipId:worker.id}});
      await tx.comment.upsert({where:{id:id(80+i)},update:{},create:{id:id(80+i),organizationId,taskId:task.id,authorId:worker.id,body:'Synthetic demo comment'}});
      await tx.activityLog.upsert({where:{organizationId_taskId_version:{organizationId,taskId:task.id,version:1}},update:{},create:{organizationId,taskId:task.id,actorId:owner.id,action:'TASK_CREATED',version:1,after:{title:task.title}}});
      const event=await tx.outboxEvent.upsert({where:{organizationId_dedupKey:{organizationId,dedupKey:`seed-${task.id}`}},update:{},create:{organizationId,eventType:'TASK_CREATED',aggregateId:task.id,payload:{taskId:task.id},dedupKey:`seed-${task.id}`,status:'PUBLISHED',publishedAt:new Date()}});
      await tx.notification.upsert({where:{organizationId_recipientId_dedupKey:{organizationId,recipientId:worker.id,dedupKey:`seed-${task.id}`}},update:{},create:{organizationId,recipientId:worker.id,eventId:event.id,dedupKey:`seed-${task.id}`,title:'Demo assignment',body:'Synthetic notification'}});
      await tx.workflowRule.upsert({where:{id:id(90+i)},update:{},create:{id:id(90+i),organizationId,name:'Demo reminder',trigger:'TASK_OVERDUE',conditions:{},actions:[{type:'NOTIFY'}],isEnabled:false}});
    }
  });
  console.log('Seed complete: two tenants and six demo accounts.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>prisma.$disconnect());
