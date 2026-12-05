import 'dotenv/config';
const secret = process.env.JWT_ACCESS_SECRET;
if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) throw new Error('JWT_ACCESS_SECRET must contain 64 random hex characters');
export const authConfig = {
  secret: Buffer.from(secret, 'hex'), issuer: 'worksphere-api', audience: 'worksphere-web',
  accessSeconds: 900, refreshMs: 7 * 24 * 60 * 60 * 1000,
  origin: new URL(process.env.FRONTEND_URL || 'http://localhost:3000').origin,
  secure: process.env.NODE_ENV === 'production', cookie: 'ws_refresh',
};
