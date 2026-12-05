# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: workspace.spec.ts >> owner signs in, refreshes session and signs out
- Location: tests\workspace.spec.ts:7:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: 'Sign out', exact: true })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('button', { name: 'Sign out', exact: true }) with timeout 5000ms
  - waiting for getByRole('button', { name: 'Sign out', exact: true })

```

```yaml
- main:
  - heading "WorkSphere" [level=2]
  - paragraph: Your team's work, in one place.
  - heading "Welcome back" [level=1]
  - text: Email
  - textbox "Email": owner@worksphere.example
  - text: Password
  - textbox "Password": LocalPhase12Test!123
  - button "Sign in"
  - alert: Too many requests
  - button "Create account"
- alert
```

# Test source

```ts
  1 | import {test,expect} from '@playwright/test';
  2 | const password=process.env.SEED_PASSWORD||'';
  3 | const api=process.env.WS_E2E_API||'http://localhost:5500';
  4 | const origin=process.env.WS_E2E_URL||'http://localhost:3500';
  5 | if(process.env.ALLOW_PHASE12_TESTS!=='yes'||api!=='http://localhost:5500'||origin!=='http://localhost:3500'||!password)throw Error('Use isolated Phase 12 environment');
  6 | test('protected navigation redirects anonymous user',async({page})=>{await page.goto('/workspace');await expect(page).toHaveURL(/\/login/);await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();});
> 7 | test('owner signs in, refreshes session and signs out',async({page})=>{await page.goto('/login');await page.getByLabel('Email',{exact:true}).fill('owner@worksphere.example');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('button',{name:'Sign out',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('button',{name:'Sign out',exact:true})).toBeVisible();await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL(/\/login/);});
    |                                                                                                                                                                                                                                                                                                                                                                                    ^ Error: expect(locator).toBeVisible() failed
  8 | test('two API clients cannot overwrite the same task version',async({playwright})=>{const a=await playwright.request.newContext({baseURL:api,extraHTTPHeaders:{Origin:origin}});const b=await playwright.request.newContext({baseURL:api,extraHTTPHeaders:{Origin:origin}});try{async function login(c:typeof a,email:string){const r=await c.post('/api/v1/auth/login',{data:{email,password}});expect(r.status()).toBe(200);return {Authorization:'Bearer '+(await r.json()).data.accessToken};}const ha=await login(a,'owner@worksphere.example');const hb=await login(b,'manager@worksphere.example');const org='8a000000-0000-4000-8000-000000000010';const base=`/api/v1/organizations/${org}/projects`;const p=await a.post(base,{headers:ha,data:{name:'E2E concurrency',key:'E'+Date.now()}});expect(p.status()).toBe(201);const project=(await p.json()).data.id;const path=base+'/'+project;const activate=await a.patch(path+'/status',{headers:ha,data:{status:'ACTIVE'}});expect(activate.status()).toBe(200);const members=await a.get(`/api/v1/organizations/${org}/members`,{headers:ha});expect(members.status()).toBe(200);const manager=(await members.json()).data.find((m:any)=>m.role==='PROJECT_MANAGER');expect(manager).toBeTruthy();expect((await a.post(path+'/members',{headers:ha,data:{membershipId:manager.id}})).status()).toBe(201);const r=await a.post(path+'/tasks',{headers:ha,data:{title:'E2E simultaneous edits'}});expect(r.status()).toBe(201);const task=(await r.json()).data;const t=path+'/tasks/'+task.id;const result=await Promise.all([a.patch(t,{headers:ha,data:{version:task.version,title:'Owner edit'}}),b.patch(t,{headers:hb,data:{version:task.version,title:'Manager edit'}})]);expect(result.map(x=>x.status()).sort()).toEqual([200,409]);const latest=await a.get(t,{headers:ha});expect(latest.status()).toBe(200);expect((await latest.json()).data.version).toBe(task.version+1);}finally{await a.dispose();await b.dispose();}});
  9 | 
```