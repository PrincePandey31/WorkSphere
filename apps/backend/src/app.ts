import analyticsRoutes from './modules/analytics/analytics.routes.js';
import taskRoutes from './modules/tasks/tasks.routes.js';
import projectRoutes from './modules/projects/projects.routes.js';
import workspaceRoutes from './modules/workspace/workspace.routes.js';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { prisma } from './config/database.js';
import { redis } from './config/redis.js';
import { authConfig } from './config/auth.js';
import authRoutes from './modules/auth/auth.routes.js';
import accessRoutes from './modules/auth/access.routes.js';
import swaggerUi from "swagger-ui-express";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { requestId,errorHandler,ApiError,asyncRoute } from './middleware/errors.js';
export const app = express();

app.set("trust proxy", 1);
import integrationRoutes, {
  webhookRoutes
} from "./modules/integrations/routes.js";
app.disable('x-powered-by');
app.use(requestId,helmet(),cors({origin:authConfig.origin,credentials:true}),express.json({limit:'1mb'}),cookieParser());
app.get('/health',(_req,res)=>{res.json({status:'healthy',service:'worksphere-api'});});
app.get('/ready',asyncRoute(async(_req,res)=>{
  const [db,cache]=await Promise.allSettled([prisma.$queryRaw`SELECT 1`,redis.ping()]);
  const databaseReady=db.status==='fulfilled',redisReady=cache.status==='fulfilled' && cache.value==='PONG';
  const ready=databaseReady&&redisReady;
  res.status(ready?200:503).json({status:ready?'ready':'not_ready',services:{database:databaseReady?'connected':'unavailable',redis:redisReady?'connected':'unavailable'}});
}));
app.get('/api/v1',(_req,res)=>{res.json({success:true,message:'Welcome to WorkSphere API'});});
app.use('/api/v1/auth',authRoutes);
app.use('/api/v1',workspaceRoutes);
app.use('/api/v1',projectRoutes);
app.use('/api/v1',taskRoutes);
app.use('/api/v1',analyticsRoutes);
app.use('/api/v1',accessRoutes);
app.use((_req,_res,next)=>next(new ApiError(404,'NOT_FOUND','Resource not found')));
app.use(errorHandler);
app.use("/api/v1", integrationRoutes);
app.use(
  requestId,
  helmet(),
  cors({
    origin: authConfig.origin,
    credentials: true
  })
);

app.use("/api/v1/webhooks", webhookRoutes);

app.use(
  express.json({ limit: "1mb" }),
  cookieParser()
);
if (process.env.NODE_ENV === "development") {
  const openapi = JSON.parse(
    readFileSync(
      resolve(
        process.cwd(),
        "../../docs/api/openapi.json"
      ),
      "utf8"
    )
  );

  app.get("/openapi.json", (_req, res) => {
    res.json(openapi);
  });

  app.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(openapi)
  );
}
