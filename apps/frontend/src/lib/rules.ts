export const taskStatuses=['TODO','IN_PROGRESS','IN_REVIEW','DONE','CANCELLED'] as const;
export const priorities=['LOW','MEDIUM','HIGH','URGENT'] as const;
export const roles=['OWNER','PROJECT_MANAGER','MEMBER','AUDITOR'] as const;
export const projectTransitions:Record<string,string[]>={PLANNED:['ACTIVE','ARCHIVED'],ACTIVE:['ON_HOLD','COMPLETED','ARCHIVED'],ON_HOLD:['ACTIVE','ARCHIVED'],COMPLETED:['ARCHIVED'],ARCHIVED:[]};
export const taskTransitions:Record<string,string[]>={TODO:['IN_PROGRESS','CANCELLED'],IN_PROGRESS:['TODO','IN_REVIEW','DONE','CANCELLED'],IN_REVIEW:['IN_PROGRESS','DONE','CANCELLED'],DONE:[],CANCELLED:[]};
export const canManage=(role:string)=>role==='OWNER'||role==='PROJECT_MANAGER';
export const canAudit=(role:string)=>role==='OWNER'||role==='AUDITOR';
export const revision=(version:number,fields:Record<string,unknown>={})=>({...fields,version});
