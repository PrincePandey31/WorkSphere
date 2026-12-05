import { z } from 'zod';
const email=z.string().trim().email().max(255).transform(v=>v.toLowerCase());
const password=z.string().min(12).refine(v=>Buffer.byteLength(v,'utf8')<=72,'Password exceeds bcrypt byte limit');
export const registration=z.object({name:z.string().trim().min(2).max(150),email,password}).strict();
export const login=z.object({email,password:z.string().min(1).refine(v=>Buffer.byteLength(v,'utf8')<=72)}).strict();
