import { Router,type RequestHandler,type CookieOptions } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authConfig as c } from '../../config/auth.js';
import { ApiError,asyncRoute } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { registration,login } from './auth.validation.js';
import * as service from './auth.service.js';
const router=Router();
const cookie:CookieOptions={httpOnly:true,secure:c.secure,sameSite:'strict',path:'/api/v1/auth'};
const origin:RequestHandler=(req,_res,next)=>{
  if(req.get('Origin')!==c.origin) return next(new ApiError(403,'ORIGIN_DENIED','Untrusted request origin'));
  next();
};
const limit=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false,handler:(_req,res)=>{res.status(429).json({success:false,error:{code:'RATE_LIMITED',message:'Too many requests'},requestId:res.locals.requestId});}});
router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
router.post('/register',origin,limit,asyncRoute(async(req,res)=>{
  const user=await service.register(registration.parse(req.body));res.status(201).json({success:true,data:user});
}));
router.post('/login',origin,limit,asyncRoute(async(req,res)=>{
  const session=await service.authenticate(login.parse(req.body));
  res.cookie(c.cookie,session.refreshToken,{...cookie,expires:session.expiresAt});
  res.json({success:true,data:{accessToken:session.accessToken,expiresIn:c.accessSeconds}});
}));
router.post('/refresh',origin,limit,asyncRoute(async(req,res)=>{
  try {
    const session=await service.rotate(req.cookies?.[c.cookie]);
    res.cookie(c.cookie,session.refreshToken,{...cookie,expires:session.expiresAt});
    res.json({success:true,data:{accessToken:session.accessToken,expiresIn:c.accessSeconds}});
  } catch(e) { if(e instanceof ApiError && e.status===401) res.clearCookie(c.cookie,cookie);throw e; }
}));
router.post('/logout',origin,asyncRoute(async(req,res)=>{
  await service.logout(req.cookies?.[c.cookie]);res.clearCookie(c.cookie,cookie);res.status(204).end();
}));
router.get('/me',requireAuth,(_req,res)=>{res.json({success:true,data:res.locals.auth.user});});
export default router;
