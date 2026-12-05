import 'dotenv/config';
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma, type Organization, type Task } from '../src/generated/prisma/client.js';
const url=process.env.DATABASE_URL;
if (!url || process.env.NODE_ENV !== 'development' || !['localhost','127.0.0.1'].includes(new URL(url).hostname)) throw new Error('Local development database required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:url})});
after(()=>db.$disconnect());
const rollback=new Error('intentional rollback');
async function fixture(fn:(tx:Prisma.TransactionClient,a:Organization,b:Organization,task:Task)=>Promise<void>) {
  await assert.rejects(db.$transaction(async tx=>{
    const a=await tx.organization.findUniqueOrThrow({where:{slug:'demo-alpha'}});
    const b=await tx.organization.findUniqueOrThrow({where:{slug:'demo-beta'}});
    const task=await tx.task.findFirstOrThrow({where:{organizationId:a.id,parentId:null}});
    await fn(tx,a,b,task);
    throw rollback;
  }), e=>e===rollback);
}
function code(expected:string) {return (e:unknown)=>typeof e==='object' && e!==null && 'code' in e && e.code===expected;}
test('rejects task referencing another tenant project',async()=>{
 await assert.rejects(db.$transaction(async tx=>{
  const a=await tx.organization.findUniqueOrThrow({where:{slug:'demo-alpha'}});
  const b=await tx.organization.findUniqueOrThrow({where:{slug:'demo-beta'}});
  const project=await tx.project.findFirstOrThrow({where:{organizationId:b.id}});
  const owner=await tx.membership.findFirstOrThrow({where:{organizationId:a.id,role:'OWNER'}});
  await tx.task.create({data:{organizationId:a.id,projectId:project.id,createdById:owner.id,title:'Invalid tenant task'}});
  throw rollback;
 }),code('P2003'));
});
test('rejects duplicate membership',async()=>{
 await assert.rejects(db.$transaction(async tx=>{
  const a=await tx.organization.findUniqueOrThrow({where:{slug:'demo-alpha'}});
  const m=await tx.membership.findFirstOrThrow({where:{organizationId:a.id}});
  await tx.membership.create({data:{organizationId:a.id,userId:m.userId,role:m.role}});
  throw rollback;
 }),code('P2002'));
});
test('rejects duplicate notification',async()=>{
 await assert.rejects(db.$transaction(async tx=>{
  const a=await tx.organization.findUniqueOrThrow({where:{slug:'demo-alpha'}});
  const n=await tx.notification.findFirstOrThrow({where:{organizationId:a.id}});
  await tx.notification.create({data:{organizationId:a.id,recipientId:n.recipientId,dedupKey:n.dedupKey,title:'Duplicate',body:'Duplicate'}});
  throw rollback;
 }),code('P2002'));
});
test('version predicate rejects stale update',async()=>{
 await fixture(async(tx,a,_b,t)=>{
  const where={id:t.id,organizationId:a.id,version:t.version};
  const first=await tx.task.updateMany({where,data:{version:{increment:1}}});
  const second=await tx.task.updateMany({where,data:{version:{increment:1}}});
  assert.equal(first.count,1); assert.equal(second.count,0);
 });
});
test('rejects invalid task version at database layer', async () => {
  await assert.rejects(
    db.$transaction(async (tx) => {
      const a = await tx.organization.findUniqueOrThrow({
        where: { slug: 'demo-alpha' }
      });

      const t = await tx.task.findFirstOrThrow({
        where: { organizationId: a.id }
      });

      await tx.$executeRaw`
        UPDATE tasks
        SET version = 0
        WHERE id = ${t.id}::uuid
      `;

      throw rollback;
    }),

    (error: unknown) => {
      if (!(error instanceof Error)) {
        return false;
      }

      return (
        error.message.includes('23514') &&
        error.message.includes('tasks_version_check') &&
        error.message.includes('violates check constraint')
      );
    }
  );
});