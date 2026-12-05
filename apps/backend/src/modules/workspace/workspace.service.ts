import {randomBytes,createHash} from 'node:crypto';
import {z} from 'zod';
import {ApiError} from '../../middleware/errors.js';
import type {OrganizationRole, Membership} from '../../generated/prisma/client.js';
import * as R from './workspace.repository.js';
import * as V from './workspace.validation.js';
export type Actor={userId:string;familyId:string;requestId:string};
const owner:OrganizationRole[]=['OWNER'];
const managers:OrganizationRole[]=['OWNER','PROJECT_MANAGER'];
const conflict=(message:string)=>new ApiError(409,'CONFLICT',message);
const forbidden=()=>new ApiError(403,'FORBIDDEN','Insufficient permissions');
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
async function safe<T>(fn:()=>Promise<T>):Promise<T>{try{return await fn();}catch(e){if((e as {code?:string})?.code==='P2002')throw conflict('Resource already exists');throw e;}}
// All workspace mutations lock the organization, then the acting user. Future mutation modules must follow the same ordering.
async function scoped<T>(a:Actor,org:string,roles:OrganizationRole[]|null,write:boolean,fn:(tx:R.Tx,m:Membership)=>Promise<T>){return safe(()=>R.transaction(async tx=>{
 if(write){await R.lockOrg(tx,org);await R.lockUser(tx,a.userId);}
 await R.activeSession(tx,a.userId,a.familyId);
 const m=await R.membership(tx,org,a.userId);if(!m)throw R.notFound();if(roles&&!roles.includes(m.role))throw forbidden();return fn(tx,m);
}));}
export const createOrganization=(a:Actor,input:z.infer<typeof V.organizationCreate>)=>safe(()=>R.transaction(async tx=>{
 await R.lockUser(tx,a.userId);await R.activeSession(tx,a.userId,a.familyId);
 const organization=await tx.organization.create({data:input});
 const m=await tx.membership.create({data:{organizationId:organization.id,userId:a.userId,role:'OWNER'}});
 await R.audit(tx,organization.id,m.id,a.requestId,'ORGANIZATION_CREATED','Organization',organization.id);return {organization,membershipId:m.id,role:m.role};
}));
export const organizations=(a:Actor,p:V.Page)=>R.transaction(async tx=>{await R.activeSession(tx,a.userId,a.familyId);return R.listOrganizations(tx,a.userId,p);});
export const organization=(a:Actor,o:string)=>scoped(a,o,null,false,tx=>tx.organization.findUniqueOrThrow({where:{id:o}}));
export const updateOrganization=(a:Actor,o:string,input:z.infer<typeof V.organizationUpdate>)=>scoped(a,o,owner,true,async(tx,m)=>{
 const data=await tx.organization.update({where:{id:o},data:input});await R.audit(tx,o,m.id,a.requestId,'ORGANIZATION_UPDATED','Organization',o,{fields:Object.keys(input)});return data;
});
export const members=(a:Actor,o:string,p:V.Page)=>scoped(a,o,null,false,tx=>R.listMembers(tx,o,p));
export const updateMember=(a:Actor,o:string,id:string,input:z.infer<typeof V.memberUpdate>)=>scoped(a,o,owner,true,async(tx,m)=>{
 const target=await R.findMember(tx,o,id);const nextRole=input.role??target.role,nextActive=input.isActive??target.isActive;
 if(nextActive&&!target.user.isActive)throw conflict('Account is disabled');
 if(target.role==='OWNER'&&target.isActive&&(nextRole!=='OWNER'||!nextActive)){
  const remaining=await tx.membership.count({where:{organizationId:o,id:{not:id},role:'OWNER',isActive:true,user:{isActive:true}}});if(!remaining)throw conflict('Organization must retain an active owner');
 }
 const data=await tx.membership.update({where:{organizationId_id:{organizationId:o,id}},data:input,select:R.memberSelect});
 if(!nextActive){await tx.teamMember.deleteMany({where:{organizationId:o,membershipId:id}});await tx.projectMember.deleteMany({where:{organizationId:o,membershipId:id}});}
 await R.audit(tx,o,m.id,a.requestId,'MEMBERSHIP_UPDATED','Membership',id,{before:{role:target.role,isActive:target.isActive},after:{role:nextRole,isActive:nextActive}});return data;
});
export const invitations=(a:Actor,o:string,p:V.Page)=>scoped(a,o,owner,false,tx=>R.listInvitations(tx,o,p));
export const createInvitation=(a:Actor,o:string,input:z.infer<typeof V.inviteCreate>)=>scoped(a,o,owner,true,async(tx,m)=>{
 const existing=await tx.membership.findFirst({where:{organizationId:o,user:{email:input.email}}});if(existing)throw conflict('Membership already exists; manage it directly');
 await tx.invitation.updateMany({where:{organizationId:o,email:input.email,status:'PENDING',expiresAt:{lte:new Date()}},data:{status:'EXPIRED'}});
 const pending=await tx.invitation.findFirst({where:{organizationId:o,email:input.email,status:'PENDING'}});if(pending)throw conflict('Pending invitation already exists');
 const token=randomBytes(32).toString('hex');const invitation=await tx.invitation.create({data:{organizationId:o,invitedById:m.id,email:input.email,role:input.role,tokenHash:digest(token),expiresAt:new Date(Date.now()+48*3600*1000)},select:R.invitationSelect});
 await R.audit(tx,o,m.id,a.requestId,'INVITATION_CREATED','Invitation',invitation.id,{role:input.role});return {invitation,token};
});
export const revokeInvitation=(a:Actor,o:string,id:string)=>scoped(a,o,owner,true,async(tx,m)=>{
 const i=await R.findInvitation(tx,o,id);if(i.status!=='PENDING')throw conflict('Invitation is not pending');
 const data=await tx.invitation.update({where:{organizationId_id:{organizationId:o,id}},data:{status:'REVOKED'},select:R.invitationSelect});await R.audit(tx,o,m.id,a.requestId,'INVITATION_REVOKED','Invitation',id);return data;
});
export const acceptInvitation=(a:Actor,token:string)=>safe(()=>R.transaction(async tx=>{
 const tokenHash=digest(token);const hint=await tx.invitation.findUnique({where:{tokenHash},select:{organizationId:true}});if(!hint)throw R.notFound();
 const o=hint.organizationId;await R.lockOrg(tx,o);await R.lockUser(tx,a.userId);await R.activeSession(tx,a.userId,a.familyId);
 const i=await tx.invitation.findUnique({where:{tokenHash},include:{organization:true}});
 const user=await tx.user.findUniqueOrThrow({where:{id:a.userId},select:{email:true}});
 if(!i||i.organization.status!=='ACTIVE'||i.email!==user.email)throw R.notFound();
 if(i.status!=='PENDING'||i.expiresAt<=new Date())throw conflict('Invitation is no longer valid');
 if(i.role==='OWNER')throw forbidden();
 const inviter=await tx.membership.findFirst({where:{organizationId:o,id:i.invitedById,role:'OWNER',isActive:true,user:{isActive:true}}});if(!inviter)throw conflict('Invitation issuer is no longer authorized');
 if(await tx.membership.findFirst({where:{organizationId:o,userId:a.userId}}))throw conflict('Membership already exists');
 const m=await tx.membership.create({data:{organizationId:o,userId:a.userId,role:i.role},select:R.memberSelect});
 await tx.invitation.update({where:{id:i.id},data:{status:'ACCEPTED',acceptedAt:new Date()}});await R.audit(tx,o,m.id,a.requestId,'INVITATION_ACCEPTED','Invitation',i.id,{membershipId:m.id});return m;
}));
export const teams=(a:Actor,o:string,p:V.Page)=>scoped(a,o,null,false,tx=>R.listTeams(tx,o,p));
export const team=(a:Actor,o:string,id:string)=>scoped(a,o,null,false,tx=>R.findTeam(tx,o,id));
export const createTeam=(a:Actor,o:string,input:z.infer<typeof V.teamCreate>)=>scoped(a,o,managers,true,async(tx,m)=>{const t=await tx.team.create({data:{organizationId:o,...input}});await R.audit(tx,o,m.id,a.requestId,'TEAM_CREATED','Team',t.id);return t;});
export const updateTeam=(a:Actor,o:string,id:string,input:z.infer<typeof V.teamUpdate>)=>scoped(a,o,managers,true,async(tx,m)=>{await R.findTeam(tx,o,id);const t=await tx.team.update({where:{organizationId_id:{organizationId:o,id}},data:input});await R.audit(tx,o,m.id,a.requestId,'TEAM_UPDATED','Team',id,{fields:Object.keys(input)});return t;});
export const archiveTeam=(a:Actor,o:string,id:string)=>scoped(a,o,managers,true,async(tx,m)=>{await R.findTeam(tx,o,id);await tx.team.update({where:{organizationId_id:{organizationId:o,id}},data:{archivedAt:new Date()}});await R.audit(tx,o,m.id,a.requestId,'TEAM_ARCHIVED','Team',id);});
export const teamMembers=(a:Actor,o:string,id:string,p:V.Page)=>scoped(a,o,null,false,async tx=>{await R.findTeam(tx,o,id);return R.listTeamMembers(tx,o,id,p);});
export const addTeamMember=(a:Actor,o:string,id:string,membershipId:string)=>scoped(a,o,managers,true,async(tx,m)=>{await R.findTeam(tx,o,id);const target=await R.findMember(tx,o,membershipId);if(!target.isActive||!target.user.isActive)throw conflict('Membership is inactive');const link=await tx.teamMember.create({data:{organizationId:o,teamId:id,membershipId}});await R.audit(tx,o,m.id,a.requestId,'TEAM_MEMBER_ADDED','Team',id,{membershipId});return link;});
export const removeTeamMember=(a:Actor,o:string,id:string,membershipId:string)=>scoped(a,o,managers,true,async(tx,m)=>{await R.findTeam(tx,o,id);const result=await tx.teamMember.deleteMany({where:{organizationId:o,teamId:id,membershipId}});if(!result.count)throw R.notFound();await R.audit(tx,o,m.id,a.requestId,'TEAM_MEMBER_REMOVED','Team',id,{membershipId});});
export const auditLogs=(a:Actor,o:string,p:V.Page)=>scoped(a,o,['OWNER','AUDITOR'],false,tx=>R.listAudit(tx,o,p));
