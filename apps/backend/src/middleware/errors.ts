import type { RequestHandler, ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { randomUUID } from 'node:crypto';
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const asyncRoute = (fn: RequestHandler): RequestHandler => (req,res,next) => {
  Promise.resolve().then(() => fn(req,res,next)).catch(next);
};
export const requestId: RequestHandler = (_req,res,next) => {
  res.locals.requestId = randomUUID(); res.setHeader('X-Request-ID',res.locals.requestId); next();
};
export const errorHandler: ErrorRequestHandler = (err, _req,res,next) => {
  if(res.headersSent) { next(err); return; }
  let status=500, code='INTERNAL_ERROR', message='An unexpected error occurred';
  if(err instanceof ApiError) ({status,code,message}=err);
  else if(err instanceof ZodError) { status=400; code='VALIDATION_ERROR'; message='Invalid request input'; }
  else if(err?.type==='entity.parse.failed') {status=400;code='INVALID_JSON';message='Invalid JSON';}
  else if(err?.type==='entity.too.large') {status=413;code='PAYLOAD_TOO_LARGE';message='Request too large';}
  if(status===500) console.error(JSON.stringify({event:'request_failed',requestId:res.locals.requestId,errorType:err?.name || 'Error'}));
  res.status(status).json({success:false,error:{code,message},requestId:res.locals.requestId});
};
