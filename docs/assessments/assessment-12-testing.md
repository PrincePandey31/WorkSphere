# Assessment 12 — Comprehensive testing

Run `scripts/test-all.ps1` in a fresh PowerShell process. See Phase 12 README for setup. Use isolated Compose services, synthetic seeded accounts, and dry-run providers. Never point at production. Preserve actual test logs, coverage reports and Playwright traces (sanitize credentials). 

| Area | Evidence | Status |
|---|---|---|
| DB integrity | integrity.test.ts | Local run pending |
| Auth security | auth.test.ts, phase12-security.test.ts | Local run pending |
| Tenant boundaries | workspace/projects/tasks tests | Local run pending |
| Capstone | tasks.test.ts, Playwright API race | Local run pending |
| Queue recovery | policy/realtime/queue tests | Local run pending |
| Integrations | policy and signed webhook tests | Local run pending |
| Frontend | Vitest and browser login/logout | Local run pending |
| Python | pytest + HTTPX + coverage | Local run pending |

Record command, commit SHA, timestamp, environment, tests passed/failed/skipped and coverage line/branch/function totals. Do not equate coverage with correctness. Add tests for remaining hardening gaps in hardening/README.md. Suggested initial coverage targets: 75% backend/ frontend lines, 85% Python lines, 100% critical scenario assertions. These are targets, not verified results. Full browser CRUD, DnD, notification delivery, provider failure and room authorization E2E remain release gates.
