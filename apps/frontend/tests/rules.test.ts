import {describe,it,expect} from 'vitest';
import {revision,canManage,canAudit,taskTransitions,projectTransitions} from '../src/lib/rules';
describe('Role and lifecycle rules',()=>{
 it('limits writes and audit access',()=>{expect(canManage('MEMBER')).toBe(false);expect(canManage('PROJECT_MANAGER')).toBe(true);expect(canManage('AUDITOR')).toBe(false);expect(canAudit('AUDITOR')).toBe(true);expect(canAudit('MEMBER')).toBe(false);});
 it('keeps archived and completed task states terminal',()=>{expect(taskTransitions.DONE).toEqual([]);expect(taskTransitions.TODO).not.toContain('DONE');expect(projectTransitions.ARCHIVED).toEqual([]);});
 it('preserves expected revision even if fields contain a version',()=>{expect(revision(1,{title:'Edited',version:2})).toEqual({title:'Edited',version:1});});
});
