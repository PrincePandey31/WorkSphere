import type {Prisma,Membership} from '../../generated/prisma/client.js';
import * as W from '../workspace/workspace.repository.js';
import type {Page} from '../workspace/workspace.validation.js';
export {transaction,lockOrg,lockUser,activeSession,membership,notFound,audit} from '../workspace/workspace.repository.js';
export type {Tx} from '../workspace/workspace.repository.js';
export const visibility=(m:Membership):Prisma.ProjectWhereInput=>m.role==='OWNER'||m.role==='AUDITOR'?{}:{members:{some:{membershipId:m.id}}};
export async function project(tx:W.Tx,o:string,id:string,m:Membership){const p=await tx.project.findFirst({where:{organizationId:o,id,...visibility(m)}});if(!p)throw W.notFound();return p;}
export async function milestone(tx:W.Tx,o:string,p:string,id:string){const m=await tx.milestone.findFirst({where:{organizationId:o,projectId:p,id}});if(!m)throw W.notFound();return m;}
export async function listProjects(tx:W.Tx,where:Prisma.ProjectWhereInput,p:Page){return {data:await tx.project.findMany({where,...W.pageArgs(p)}),meta:W.pageMeta(p,await tx.project.count({where}))};}
export async function listMilestones(tx:W.Tx,where:Prisma.MilestoneWhereInput,p:Page){return {data:await tx.milestone.findMany({where,...W.pageArgs(p)}),meta:W.pageMeta(p,await tx.milestone.count({where}))};}
export async function listMembers(tx:W.Tx,o:string,id:string,p:Page){const where={organizationId:o,projectId:id,membership:{isActive:true,user:{isActive:true}}};return {data:await tx.projectMember.findMany({where,...W.pageArgs(p),select:{id:true,projectId:true,membershipId:true,createdAt:true,membership:{select:W.memberSelect}}}),meta:W.pageMeta(p,await tx.projectMember.count({where}))};}
// Project history uses AuditLog because ActivityLog requires a taskId.
export async function history(tx:W.Tx,o:string,id:string,p:Page){const where:Prisma.AuditLogWhereInput={organizationId:o,resourceType:'Project',resourceId:id};return {data:await tx.auditLog.findMany({where,skip:(p.page-1)*p.limit,take:p.limit,orderBy:[{createdAt:'desc'},{id:'desc'}]}),meta:W.pageMeta(p,await tx.auditLog.count({where}))};}
