import {createHash} from 'node:crypto';
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function matches(c:{status?:string;priority?:string},t:{status:string;priority:string}){return (!c.status||c.status===t.status)&&(!c.priority||c.priority===t.priority);}
export const calendarId=(o:string,id:string)=>digest(`${o}/${id}`);
export function retryable(status:number){return status===408||status===429||status>=500;}
