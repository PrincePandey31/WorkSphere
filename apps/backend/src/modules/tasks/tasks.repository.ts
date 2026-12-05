import type {Prisma,Task,Membership} from '../../generated/prisma/client.js';
import * as W from '../workspace/workspace.repository.js';
import type {Page} from '../workspace/workspace.validation.js';
import {ApiError} from '../../middleware/errors.js';
export {transaction,lockOrg,lockUser,activeSession,membership,notFound,audit,pageArgs,pageMeta} from '../workspace/workspace.repository.js';
export {project,milestone} from '../projects/projects.repository.js';
export type {Tx} from '../workspace/workspace.repository.js';
export const conflict=(message:string)=>new ApiError(409,'CONFLICT',message);
export const snapshot=(v:object):Prisma.InputJsonObject=>JSON.parse(JSON.stringify(v));
export async function task(tx:W.Tx,o:string,p:string,id:string){const t=await tx.task.findFirst({where:{organizationId:o,projectId:p,id}});if(!t)throw W.notFound();return t;}
export async function list(tx:W.Tx,where:Prisma.TaskWhereInput,q:Page){return {data:await tx.task.findMany({where,...W.pageArgs(q)}),meta:W.pageMeta(q,await tx.task.count({where}))};}
export async function bump(tx:W.Tx,t:Task,version:number,data:Prisma.TaskUncheckedUpdateManyInput={}){const r=await tx.task.updateMany({where:{id:t.id,organizationId:t.organizationId,projectId:t.projectId,version},data:{...data,version:{increment:1}}});if(r.count!==1)throw conflict('Stale task version; reload before retrying');return task(tx,t.organizationId,t.projectId,t.id);}
export async function record(tx:W.Tx,m:Membership,requestId:string,t:Task,action:string,before?:object,after:object=t,extraRecipients:string[]=[]){
 const o=t.organizationId;const details=snapshot(after);
 await tx.activityLog.create({data:{organizationId:o,taskId:t.id,actorId:m.id,action,version:t.version,...(before?{before:snapshot(before)}:{}),after:details}});
 await W.audit(tx,o,m.id,requestId,action,'Task',t.id,{projectId:t.projectId,version:t.version,...(before?{before:snapshot(before)}:{}),after:details});
 const links=await tx.taskAssignee.findMany({where:{organizationId:o,taskId:t.id},select:{membershipId:true}});
 const recipientIds=[...new Set([...links.map(x=>x.membershipId),...extraRecipients])].filter(id=>id!==m.id);
 await tx.outboxEvent.create({data:{organizationId:o,eventType:action,aggregateId:t.id,dedupKey:`task:${t.id}:v${t.version}`,payload:{taskId:t.id,projectId:t.projectId,version:t.version,recipientIds,actorId:m.id}}});
}
// Recursive UNION (not UNION ALL) terminates even if historical bad data contains a cycle.
export async function wouldCycle(tx:W.Tx,o:string,p:string,taskId:string,dependsOnId:string){const rows=await tx.$queryRaw<{found:boolean}[]>`WITH RECURSIVE reachable(id) AS (SELECT ${dependsOnId}::uuid UNION SELECT d."dependsOnId" FROM "task_dependencies" d JOIN reachable r ON d."taskId"=r.id WHERE d."organizationId"=${o}::uuid AND d."projectId"=${p}::uuid) SELECT EXISTS(SELECT 1 FROM reachable WHERE id=${taskId}::uuid) AS found`;return rows[0].found;}
