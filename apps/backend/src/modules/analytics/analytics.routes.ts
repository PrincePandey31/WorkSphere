import {Router} from 'express';
import {z} from 'zod';
import {requireAuth} from '../../middleware/auth.js';
import {ApiError,asyncRoute} from '../../middleware/errors.js';
import * as R from '../projects/projects.repository.js';
const router=Router();
const params=z.object({organizationId:z.string().uuid(),projectId:z.string().uuid()});
const query=z.object({days:z.coerce.number().int().min(1).max(365).default(30)}).strict();
router.get('/organizations/:organizationId/projects/:projectId/analytics',requireAuth,asyncRoute(async(req,res)=>{
 const {organizationId:o,projectId:p}=params.parse(req.params);const {days}=query.parse(req.query);
 const {user,familyId}=res.locals.auth;
 const token=process.env.ANALYTICS_SERVICE_TOKEN;const base=process.env.ANALYTICS_SERVICE_URL;
 if(!token||token.length<32||!base)throw new ApiError(503,'ANALYTICS_UNAVAILABLE','Analytics service not configured');
 const snapshot=await R.transaction(async tx=>{
  await R.lockOrg(tx,o);await R.lockUser(tx,user.id);await R.activeSession(tx,user.id,familyId);
  const m=await R.membership(tx,o,user.id);if(!m)throw R.notFound();await R.project(tx,o,p,m);
  if(m.role==='MEMBER')throw new ApiError(403,'FORBIDDEN','Project analytics requires manager, owner or auditor access');
  const rows=await tx.task.findMany({where:{organizationId:o,projectId:p},take:5001,orderBy:{id:'asc'},select:{id:true,status:true,createdAt:true,startedAt:true,completedAt:true,dueAt:true,archivedAt:true,estimatedMinutes:true,assignees:{take:101,select:{membershipId:true}}}});
  if(rows.length>5000||rows.some(t=>t.assignees.length>100))throw new ApiError(413,'ANALYTICS_LIMIT','Project exceeds synchronous analytics limit; use offline export processing');
  const asOf=new Date();return {asOf:asOf.toISOString(),periodStart:new Date(asOf.getTime()-days*86400000).toISOString(),tasks:rows.map(t=>({...t,assignees:t.assignees.map(a=>a.membershipId)}))};
 });
 let result:unknown;
 try{
  const upstream=await fetch(base.replace(/\/$/,'')+'/api/v1/analytics/report',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','X-Request-ID':res.locals.requestId},body:JSON.stringify(snapshot),signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!upstream.ok)throw Error('upstream error');result=await upstream.json();
 }catch{throw new ApiError(503,'ANALYTICS_UNAVAILABLE','Analytics temporarily unavailable or snapshot invalid');}
 res.setHeader('Cache-Control','no-store');res.json({success:true,data:result});
}));
export default router;
