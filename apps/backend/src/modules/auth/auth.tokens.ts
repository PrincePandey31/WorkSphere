import { randomBytes, createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { authConfig as c } from '../../config/auth.js';
import { ApiError } from '../../middleware/errors.js';
export const newRefresh = () => randomBytes(32).toString('hex');
export const hashRefresh = (token:string) => createHash('sha256').update(token).digest('hex');
export const validRefresh = (token:unknown): token is string => typeof token==='string' && /^[a-f0-9]{64}$/.test(token);
export const signAccess = (userId:string,familyId:string) => jwt.sign({sid:familyId,typ:'access'},c.secret,{algorithm:'HS256',subject:userId,issuer:c.issuer,audience:c.audience,expiresIn:c.accessSeconds});
const claims=z.object({sub:z.string().uuid(),sid:z.string().uuid(),typ:z.literal('access'),exp:z.number()});
export function verifyAccess(token:string) {
  try { return claims.parse(jwt.verify(token,c.secret,{algorithms:['HS256'],issuer:c.issuer,audience:c.audience})); }
  catch { throw new ApiError(401,'INVALID_ACCESS_TOKEN','Invalid or expired access token'); }
}
