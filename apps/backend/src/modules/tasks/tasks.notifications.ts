import {z} from 'zod';
import * as R from './tasks.repository.js';
const payload=z.object({taskId:z.string().uuid(),projectId:z.string().uuid(),version:z.number().int().positive(),recipientIds:z.array(z.string().uuid()),actorId:z.string().uuid()});
// Internal consumer only: future BullMQ worker calls this with a persisted event ID.
// No external side effects; duplicate deliveries are harmless.
export async function deliverTaskNotifications(organizationId:string,eventId:string){return R.transaction(async tx=>{
 await R.lockOrg(tx,organizationId);
 const event=await tx.outboxEvent.findFirst({where:{organizationId,id:eventId}});
 if(!event||!event.eventType.startsWith('TASK_'))throw R.notFound();
 const data=payload.parse(event.payload);
 if(event.aggregateId!==data.taskId||event.dedupKey!==`task:${data.taskId}:v${data.version}`)throw new Error('Invalid task event');
 const task=await tx.task.findFirst({where:{organizationId,projectId:data.projectId,id:data.taskId,organization:{status:'ACTIVE'}}});
 if(!task)return 0;
 const recipients=await tx.membership.findMany({where:{organizationId,id:{in:data.recipientIds},isActive:true,user:{isActive:true},OR:[{role:{in:['OWNER','AUDITOR']}},{projectLinks:{some:{organizationId,projectId:data.projectId}}}]},select:{id:true}});
 if(!recipients.length)return 0;
 const result=await tx.notification.createMany({data:recipients.map(r=>({organizationId,recipientId:r.id,eventId:event.id,dedupKey:event.dedupKey,title:'Task activity',body:`A task in your project changed (${event.eventType}).` })),skipDuplicates:true});
 return result.count;
});}
