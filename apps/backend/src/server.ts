import 'dotenv/config';
import { app } from './app.js';
import { prisma } from './config/database.js';
import { redis } from './config/redis.js';
const server=app.listen(Number(process.env.PORT||5000),()=>console.log('WorkSphere API listening'));
let closing=false;
function shutdown(){if(closing)return;closing=true;const timeout=setTimeout(()=>process.exit(1),10000);timeout.unref();server.close(async()=>{await Promise.allSettled([prisma.$disconnect(),redis.quit()]);clearTimeout(timeout);process.exit(0);});}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
