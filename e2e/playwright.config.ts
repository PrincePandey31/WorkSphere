import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'./tests',workers:1,retries:0,reporter:[['list'],['html',{open:'never'}]],use:{baseURL:process.env.WS_E2E_URL||'http://localhost:3500',trace:'retain-on-failure',screenshot:'only-on-failure'},projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}]});
