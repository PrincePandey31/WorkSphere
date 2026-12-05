import type { RequestHandler } from 'express';
import { prisma } from '../config/database.js';
import { verifyAccess } from '../modules/auth/auth.tokens.js';
import { publicUser } from '../modules/auth/auth.service.js';
import { ApiError,asyncRoute } from './errors.js';
export const requireAuth=asyncRoute(async(req,res,next)=>{
  const match=/^Bearer ([^\s]+)$/i.exec(req.get('Authorization')||'');
  if(!match) throw new ApiError(401,'AUTH_REQUIRED','Authentication required');
  const claims=verifyAccess(match[1]);
  const session=await prisma.refreshToken.findFirst({where:{userId:claims.sub,familyId:claims.sid,revokedAt:null,expiresAt:{gt:new Date()},user:{isActive:true}},select:{user:{select:publicUser}}});
  if(!session) throw new ApiError(401,'INVALID_SESSION','Invalid or expired session');
  res.locals.auth={user:session.user,familyId:claims.sid}; next();
});
export const requirePlatformAdmin:RequestHandler=(_req,res,next)=>{
  if(res.locals.auth?.user.platformRole!=='PLATFORM_ADMIN') return next(new ApiError(403,'FORBIDDEN','Platform administrator required'));
  next();
};
