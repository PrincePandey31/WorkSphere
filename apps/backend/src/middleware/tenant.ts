import type { RequestHandler } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { ApiError,asyncRoute } from './errors.js';
import type { OrganizationRole } from '../generated/prisma/client.js';
const uuid=z.string().uuid();
const missing=()=>new ApiError(404,'NOT_FOUND','Resource not found');
export const requireTenant=asyncRoute(async(req,res,next)=>{
  const organizationId=uuid.parse(req.params.organizationId);
  const userId=res.locals.auth?.user.id;
  if(!userId) throw new ApiError(401,'AUTH_REQUIRED','Authentication required');
  const member=await prisma.membership.findFirst({where:{organizationId,userId,isActive:true,organization:{status:'ACTIVE'}},select:{id:true,organizationId:true,role:true}});
  if(!member) throw missing();
  res.locals.tenant=member;next();
});
export const requireRole=(...roles:OrganizationRole[]):RequestHandler=>(_req,res,next)=>{
  if(!roles.includes(res.locals.tenant?.role)) return next(new ApiError(403,'FORBIDDEN','Insufficient permissions'));
  next();
};
export const requireProject=asyncRoute(async(req,res,next)=>{
  const projectId=uuid.parse(req.params.projectId);
  const tenant=res.locals.tenant;
  if(!tenant) throw missing();
  const project=await prisma.project.findFirst({where:{id:projectId,organizationId:tenant.organizationId,...(['OWNER','AUDITOR'].includes(tenant.role)?{}:{members:{some:{membershipId:tenant.id}}})}});
  if(!project) throw missing();
  res.locals.project=project; next();
});
export const requireTask=asyncRoute(async(req,res,next)=>{
  const taskId=uuid.parse(req.params.taskId);
  const tenant=res.locals.tenant, project=res.locals.project;
  if(!tenant || !project) throw missing();
  const task=await prisma.task.findFirst({where:{id:taskId,organizationId:tenant.organizationId,projectId:project.id,archivedAt:null}});
  if(!task) throw missing();
  res.locals.task=task;next();
});
