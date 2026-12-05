const BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1').replace(/\/$/, '');
export class ApiError extends Error { constructor(public status:number,message:string){super(message);} }
export type User={id:string;name:string;email:string;platformRole:string};
export type Envelope<T>={success:boolean;data:T;meta?:{page:number;limit:number;total:number;totalPages:number}};
let token:string|null=null; let identity:string|null=null; let pending:Promise<string>|null=null; let generation=0;
let onLost:()=>void=()=>{};
export function sessionListener(fn:()=>void){onLost=fn;return ()=>{onLost=()=>{};};}
export function clearSession(){generation++;token=null;identity=null;onLost();}
async function locked<T>(fn:()=>Promise<T>):Promise<T>{if(!navigator.locks)throw new Error('Use a browser with Web Locks support to safely rotate sessions.');return navigator.locks.request('worksphere-auth',fn);}
async function raw<T>(path:string,method='GET',body?:unknown,bearer?:string):Promise<Envelope<T>>{
 const r=await fetch(BASE+path,{method,credentials:'include',cache:'no-store',headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(bearer?{Authorization:`Bearer ${bearer}`}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 if(r.status===204)return {success:true,data:undefined as T};
 const j=await r.json().catch(()=>null);if(!r.ok)throw new ApiError(r.status,j?.error?.message||`Request failed (${r.status})`);if(!j?.success)throw new Error('Unexpected API response');return j;
}
async function verify(next:string){const me=(await raw<User>('/auth/me','GET',undefined,next)).data;if(identity&&identity!==me.id){clearSession();throw new ApiError(401,'Account changed in another tab; sign in again.');}identity=me.id;token=next;return me;}
export function refresh(){if(pending)return pending;const g=generation;pending=locked(async()=>{if(g!==generation)throw new ApiError(401,'Session changed');const next=(await raw<{accessToken:string}>('/auth/refresh','POST',{})).data.accessToken;if(g!==generation)throw new ApiError(401,'Session changed');await verify(next);return next;}).catch(e=>{if(e instanceof ApiError&&e.status===401)clearSession();throw e;}).finally(()=>{pending=null;});return pending;}
export async function api<T>(path:string,method='GET',body?:unknown):Promise<Envelope<T>>{const g=generation;const used=token||await refresh();try{return await raw<T>(path,method,body,used);}catch(e){if(!(e instanceof ApiError)||e.status!==401)throw e;if(g!==generation)throw e;const next=token&&token!==used?token:await refresh();if(g!==generation)throw e;try{return await raw<T>(path,method,body,next);}catch(err){if(err instanceof ApiError&&err.status===401)clearSession();throw err;}}}
export async function restore(){if(!token)await refresh();return (await api<User>('/auth/me')).data;}
export async function login(email:string,password:string){return locked(async()=>{generation++;token=null;identity=null;const r=await raw<{accessToken:string}>('/auth/login','POST',{email,password});const user=await verify(r.data.accessToken);localStorage.setItem('ws-session-event',crypto.randomUUID());return user;});}
export async function register(name:string,email:string,password:string){await raw('/auth/register','POST',{name,email,password});}
export async function logout(){await locked(async()=>{await raw('/auth/logout','POST',{});clearSession();localStorage.setItem('ws-session-event',crypto.randomUUID());});}
