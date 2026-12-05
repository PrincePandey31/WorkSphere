import { Router } from 'express';
import { prisma } from '../../config/database.js';
import { asyncRoute } from '../../middleware/errors.js';
import { requireAuth,requirePlatformAdmin } from '../../middleware/auth.js';
import { requireTenant,requireRole,requireProject,requireTask } from '../../middleware/tenant.js';
const router=Router();
router.use(requireAuth);
router.get('/platform/access',requirePlatformAdmin,(_req,res)=>{res.json({success:true,data:{platformRole:'PLATFORM_ADMIN'}});});
router.get('/organizations',asyncRoute(async(_req,res)=>{
  const data=await prisma.membership.findMany({where:{userId:res.locals.auth.user.id,isActive:true,organization:{status:'ACTIVE'}},select:{id:true,role:true,organization:{select:{id:true,name:true,slug:true}}},orderBy:{id:'asc'},take:100});res.json({success:true,data});
}));
router.get('/organizations/:organizationId/access',requireTenant,(_req,res)=>{res.json({success:true,data:res.locals.tenant});});
router.get('/organizations/:organizationId/owner-access',requireTenant,requireRole('OWNER'),(_req,res)=>{res.json({success:true,data:{allowed:true}});});
router.get('/organizations/:organizationId/projects/:projectId',requireTenant,requireProject,(_req,res)=>{res.json({success:true,data:res.locals.project});});
router.get('/organizations/:organizationId/projects/:projectId/tasks/:taskId',requireTenant,requireProject,requireTask,(_req,res)=>{res.json({success:true,data:res.locals.task});});
export default router;
