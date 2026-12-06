# WorkSphere

**Multi-tenant SaaS project management and collaboration platform**

![Next.js](https://img.shields.io/badge/Next.js-React-black) ![TypeScript](https://img.shields.io/badge/TypeScript-Backend%20%26%20Frontend-3178C6) ![Python](https://img.shields.io/badge/Python-FastAPI-3776AB) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1) ![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D) ![Docker](https://img.shields.io/badge/Docker-Compose-2496ED)

WorkSphere brings organizations, teams, projects, milestones, tasks and collaboration into a single workspace. It combines a modern web interface with a modular REST API, a separate Python analytics service and asynchronous background processing. The central engineering challenge is maintaining correct task state, audit history and notification delivery when multiple users update the same task concurrently.

Built as a full-stack engineering and system-design portfolio project, organized into 15 development phases and 15 technical assessments.

> **Deployment status:** Academic and portfolio demonstration. The application can be served from Docker Desktop through a temporary Cloudflare Quick Tunnel at no additional hosting charge. The public address is temporary; the host and tunnel must remain online. Permanent cloud hosting, live provider integrations and production operational verification are separate release gates. Use synthetic data only.

## Table of contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Authorization](#authorization)
- [Database design](#database-design)
- [Concurrency and reliability](#concurrency-and-reliability)
- [Analytics](#analytics)
- [Workflow automation and integrations](#workflow-automation-and-integrations)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Environment configuration](#environment-configuration)
- [Local development](#local-development)
- [API documentation](#api-documentation)
- [Testing and coverage](#testing-and-coverage)
- [Deployment](#deployment)
- [Operations and recovery](#operations-and-recovery)
- [Assessment roadmap](#assessment-roadmap)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)

## Features

| Module | Capabilities |
| --- | --- |
| Authentication | Registration, login, short-lived access JWTs, rotating refresh cookies, logout and session revocation |
| Organizations | Multi-tenant workspaces, memberships, invitations, role management and audit history |
| Teams | Team creation, membership management and archival |
| Projects | Project lifecycle, project membership, milestones and activity |
| Tasks | Kanban, subtasks, priorities, due dates, assignments, dependencies, comments and attachment metadata |
| Collaboration | Optimistic version checks, activity history, real-time change signals and notification center |
| Analytics | Project health, workload, throughput, cycle time, lead time, overdue analysis and CSV/JSON reports |
| Automation | Event-triggered rules, status/priority conditions, actions and execution history |
| Integrations | Resend test email, private S3-compatible storage, Google Calendar one-way synchronization and signed webhooks |
| Reliability | Transactional outbox, background workers, retries, exponential backoff, leases and dead-letter records |
| Engineering | Automated tests, API reference, container builds, CI/CD and operations runbooks |

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod, Recharts, dnd-kit |
| Business API | Node.js, Express, TypeScript, Prisma 7, Zod, Pino |
| Authentication | JWT, bcrypt, HttpOnly refresh cookies, role-based access control |
| Data | PostgreSQL, Redis, ioredis |
| Analytics | Python 3.12, FastAPI, Pydantic, Uvicorn, streaming CSV processing |
| Async processing | BullMQ, Socket.IO, Redis Pub/Sub |
| External services | Resend, MinIO/S3-compatible API, Google Calendar, Svix |
| Testing | Node test runner, Supertest, Vitest, React Testing Library, pytest, HTTPX, Playwright |
| DevOps | Docker, Compose, Nginx, GitHub Actions, GHCR, Trivy |
| Operations templates | Prometheus, Grafana, Loki, Alloy, Alertmanager, Node Exporter, Blackbox Exporter |

## Architecture

```mermaid
flowchart TD
    U[Browser or mobile browser] --> T[Optional Cloudflare HTTPS tunnel]
    T --> N[Nginx gateway]
    U --> N
    N --> F[Next.js frontend]
    N --> A[Express REST API and Socket.IO]
    A --> P[(PostgreSQL)]
    A --> R[(Redis cache and Pub/Sub)]
    A --> PY[FastAPI analytics]
    P --> D[Outbox dispatcher]
    D --> R
    R --> W[BullMQ worker]
    W --> P
    W --> PY
    W --> R
    W -. Sandbox .-> E[Resend and Google Calendar]
    A -. Optional signed links .-> S[Private S3 storage]
    M[Optional monitoring stack] -. Probes and logs .-> N
```

The browser uses a single gateway origin. The API and worker share application code but run as separate processes. PostgreSQL is the durable source of business state; Redis supports caching, queues and ephemeral real-time signals. Analytics is a separate Python service authenticated by a service credential. External providers are disabled or dry-run by default in the deployment configuration.

## Authorization

| Role | Access scope |
| --- | --- |
| Platform administrator | Platform-specific operations; no automatic tenant bypass |
| Organization owner | Organization administration, membership management, projects, workflows and audit access |
| Project manager | Authorized projects and project-management operations; selected organization team administration |
| Member | Assigned projects and permitted collaborative task operations |
| Auditor | Read-only access within the active tenant, including audit and reporting views |

The server derives user identity from the authenticated session and rechecks active membership and project access. UI role filtering improves usability but is not the security boundary. Tenant-owned relations use composite constraints and application-scoped queries; PostgreSQL row-level security is not implemented.

## Database design

The baseline Prisma schema defines 23 models:

| Domain | Models |
| --- | --- |
| Identity | User, RefreshToken |
| Tenant | Organization, Membership, Invitation, Team, TeamMember |
| Delivery | Project, ProjectMember, Milestone, Task, TaskAssignee, TaskDependency |
| Collaboration | Comment, Attachment, ActivityLog, AuditLog |
| Async and automation | OutboxEvent, Notification, WorkflowRule, WorkflowRun, WebhookEvent, JobFailure |

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : joins
    ORGANIZATION ||--o{ MEMBERSHIP : contains
    ORGANIZATION ||--o{ PROJECT : owns
    PROJECT ||--o{ TASK : contains
    PROJECT ||--o{ MILESTONE : defines
    TASK ||--o{ TASK_ASSIGNEE : has
    MEMBERSHIP ||--o{ TASK_ASSIGNEE : receives
    TASK ||--o{ ACTIVITY_LOG : records
    ORGANIZATION ||--o{ OUTBOX_EVENT : publishes
    OUTBOX_EVENT o|--o{ NOTIFICATION : generates
    WORKFLOW_RULE ||--o{ WORKFLOW_RUN : executes
    OUTBOX_EVENT ||--o{ WORKFLOW_RUN : triggers
```

See [full database diagram](docs/architecture/database.md) and `apps/backend/prisma/schema.prisma` for exact relationships, indexes and constraints. The diagram above is intentionally simplified.

## Concurrency and reliability

Task writes require an expected version. When two authorized clients submit changes to the same version, the conditional database update allows only one to succeed. The other receives HTTP 409 and must reload before retrying. The successful write records the new task version, activity history and outbox event in the same transaction.

```mermaid
sequenceDiagram
    actor A as User A
    actor B as User B
    participant API as Express
    participant DB as PostgreSQL
    participant W as Worker
    A->>API: Update expected version 4
    B->>API: Update expected version 4
    API->>DB: Conditional update and history/outbox
    DB-->>API: Commit version 5
    API-->>A: 200 OK
    API->>DB: Competing update with version 4
    DB-->>API: Version conflict
    API-->>B: 409 Conflict
    W->>DB: Process durable event
    W->>DB: Insert deduplicated notifications
    W-->>B: Change signal via API / Socket.IO
    B->>API: Reload authorized task
```

The worker uses at-least-once delivery semantics. Outbox claims, expiring leases, bounded retries and attempt fencing support recovery after interruptions. Notification uniqueness is enforced by `(organizationId, recipientId, dedupKey)`. Redis Pub/Sub signals are best-effort; clients refetch data and periodically refresh to recover missed signals. These mechanisms do not imply exactly-once execution of external side effects.

**Capstone acceptance:** one successful update, one rejected stale update, one version increment, one versioned activity record, one durable event, and no duplicate notifications for that logical event. See the [capstone runbook](docs/runbooks/capstone.md) for verification steps.

## Analytics

The analytics package supports project health, completion rate, throughput, workload, overdue tasks, cycle/lead times and on-time delivery. The FastAPI report endpoint processes up to 5,000 tasks per request. The offline CSV processor uses generators and a temporary disk-backed uniqueness index for bounded-memory processing of larger inputs.

Reports can be requested synchronously or as background jobs. Redis caches analytics snapshots with tenant/project-scoped keys and a short TTL. Authorization occurs before cache access. The reported metrics are current snapshots, not historical event replay; shared tasks may count toward multiple assignees.

## Workflow automation and integrations

Rules use a trigger, optional AND conditions and one or more actions. Supported examples include task creation, task updates, status changes and assignment events. Actions include in-app notifications, test email and task deadline calendar synchronization.

```json
{
  "name": "Notify when urgent task is completed",
  "trigger": "TASK_STATUS_CHANGED",
  "conditions": { "status": "DONE", "priority": "URGENT" },
  "actions": ["NOTIFY_ASSIGNEES"],
  "isEnabled": true
}
```

Resend uses stable idempotency keys and bounded provider retries. Webhook signatures are verified against the raw request body, with timestamp validation and unique provider event IDs. Attachment upload policies and download links are short-lived and authorization-scoped. Calendar event IDs are deterministic for one-way synchronization. Live provider operations require explicit test credentials and an allowed demo organization; these are not enabled by default. Some integration actions are API-only.

## Repository structure

```text
WorkSphere/
├── apps/
│   ├── frontend/                # Next.js UI, components, tests
│   └── backend/                 # Express API and worker
│       ├── prisma/              # Schema, migrations, seed
│       ├── src/modules/         # Auth, workspace, projects, tasks,
│       │                        # analytics, realtime, integrations
│       └── tests/
├── services/analytics/          # FastAPI and reusable Python package
├── e2e/                         # Playwright
├── scripts/                     # Test environment and test runner
├── deploy/                      # Docker Compose, proxy, release, rollback
├── ops/                         # Optional Linux operations and monitoring
├── hardening/                   # Remaining production security work
├── docs/                        # API, architecture, runbooks, assessments
├── .github/workflows/           # CI and release pipeline
├── compose.test.yml             # Isolated test infrastructure
└── docker-compose.yml           # Development infrastructure
```

## Getting started

### Prerequisites

- Git and Docker Desktop (Linux containers) or Docker Engine with Compose v2.
- Node.js 22 and Python 3.12 for non-container development and tests.
- Windows PowerShell for the supplied local setup commands.
- Existing repository with committed package lockfiles and database migrations.

Clone the repository using the GitHub **Code** button's clone URL and open the repository root. The examples below assume the repository is located at `$HOME\WorkSphere`.

### Start the complete application with Docker (recommended)

```powershell
cd "$HOME\WorkSphere"
if (!(Test-Path deploy/.env)) { .\deploy\init-local.ps1 }
$dc = @(
  '--env-file', 'deploy/.env',
  '-p', 'worksphere-container',
  '-f', 'deploy/compose.yml',
  '-f', 'deploy/compose.build.yml',
  '-f', 'deploy/compose.local.yml'
)
docker compose @dc config --quiet
docker compose @dc --parallel 1 build
docker compose @dc up -d --wait --wait-timeout 180
docker compose @dc ps -a
Invoke-RestMethod http://localhost:8080/ready
```

Open [http://localhost:8080](http://localhost:8080) and register a synthetic account. The migration container should exit with status 0. This stack has its own persistent database; existing development accounts do not automatically appear. Ensure the local `PUBLIC_ORIGIN` is `http://localhost:8080` when using the HTTP override.

Useful commands (in the same PowerShell session):

```powershell
docker compose @dc logs --tail 100 api worker
docker compose @dc logs migrate
docker compose @dc ps -a
docker compose @dc down
```

Do not use `down -v` on a database that you want to keep.

## Environment configuration

Use the repository's environment templates. Never commit actual secret values, and do not regenerate existing database credentials without coordinating the change in PostgreSQL.

| Variable | Purpose / example |
| --- | --- |
| `PUBLIC_ORIGIN` | Browser origin, e.g. `http://localhost:8080` or the current HTTPS tunnel |
| `GATEWAY_PORT` | Local gateway port, normally 8080 |
| `POSTGRES_PASSWORD` | Unique database password |
| `DATABASE_URL` | Container database URL using `postgres:5432`, not localhost |
| `REDIS_URL` | Container Redis URL using `redis:6379` |
| `JWT_ACCESS_SECRET` | Random 64-character hexadecimal signing secret |
| `ANALYTICS_SERVICE_URL` | Internal FastAPI service URL, `http://analytics:8000` |
| `ANALYTICS_SERVICE_TOKEN` | Independent service authentication secret |
| `NEXT_PUBLIC_API_URL` | `/api/v1` in the containerized frontend; local API URL in dev |
| `FRONTEND_URL` | Trusted frontend origin for Express |
| `WS_RUN_WORKER` | `yes` for the dedicated worker |
| `INTEGRATION_MODE` | `dry-run` by default |
| `INTEGRATION_ORG_ID` | Allowed synthetic integration tenant |
| `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_TEST_RECIPIENT`, `RESEND_WEBHOOK_SECRET` | Optional sandbox email configuration |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Optional private object storage |
| `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_CALENDAR_ID` | Optional dedicated demo calendar |

The deployment Compose file sets internal service addresses. For native development use loopback addresses and the actual mapped database port. Browser-visible `NEXT_PUBLIC_` variables must never contain secrets.

## Local development

Use separate terminals, and configure each service's environment first. Start the original development database and Redis from the repository root:

```powershell
docker compose up -d
```

**Backend** (port 5000):

```powershell
cd "$HOME\WorkSphere\apps\backend"
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm run dev
```

Use your existing active Prisma config filename if a `--config` option is required by your checkout. Apply migrations only to the intended development database.

**Analytics** (port 8000):

```powershell
cd "$HOME\WorkSphere\services\analytics"
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pip install -e .
# Set ANALYTICS_SERVICE_TOKEN to match the backend before starting.
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Worker** (separate terminal):

```powershell
cd "$HOME\WorkSphere\apps\backend"
$env:WS_RUN_WORKER = 'yes'
npx tsx src/modules/realtime/worker.ts
```

**Frontend** (port 3000):

```powershell
cd "$HOME\WorkSphere\apps\frontend"
npm ci
npm run dev
```

Configure the native frontend API URL to `http://localhost:5000/api/v1` and trusted backend origin to `http://localhost:3000`. Do not mix native services with the containerized deployment database unintentionally.

## API documentation

The REST API uses the `/api/v1` prefix. Health and readiness endpoints remain outside versioning. The supplied reference inventories 83 operations across 61 paths; endpoint-specific response contracts need further completion.

- [OpenAPI 3.1 specification](docs/api/openapi.json)
- [Postman collection](docs/api/WorkSphere.postman_collection.json)
- Development Swagger UI: `http://localhost:5000/docs` when enabled.
- FastAPI Swagger UI: `http://127.0.0.1:8000/docs` in native development.

Selected endpoints:

| Method | Path |
| --- | --- |
| GET | `/health`, `/ready` |
| POST | `/api/v1/auth/register`, `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/auth/logout` |
| GET | `/api/v1/auth/me` |
| GET / POST | `/api/v1/organizations` |
| GET / POST | `/api/v1/organizations/:organizationId/projects` |
| GET / POST | `/api/v1/organizations/:organizationId/projects/:projectId/tasks` |
| PATCH | `/api/v1/organizations/:organizationId/projects/:projectId/tasks/:taskId` |
| GET | `/api/v1/organizations/:organizationId/projects/:projectId/analytics` |
| POST | `/api/v1/organizations/:organizationId/projects/:projectId/analytics/jobs` |
| GET | `/api/v1/organizations/:organizationId/notifications` |
| GET / POST | `/api/v1/organizations/:organizationId/workflows` |
| POST | `/api/v1/webhooks/resend` |

Protected routes use a bearer access token. Authentication POST requests require the configured trusted Origin. Refresh uses an HttpOnly cookie. Typical errors include 400 for invalid input, 401 for missing/invalid authentication, 403 for forbidden operations, 404 for unavailable scoped resources, 409 for conflicts and 503 for unavailable dependencies. The Postman collection is a manual reference, not a safe run-all suite; some requests mutate data.

## Testing and coverage

Use the isolated test environment, not the demonstration database. Stop ordinary workers that might interact with test fixtures.

```powershell
cd "$HOME\WorkSphere"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-all.ps1
```

The test runner uses separate PostgreSQL and Redis ports (55432 and 56379), applies migrations, seeds synthetic fixtures, runs backend/frontend/Python checks and generates coverage. Install test dependencies first as described in the assessment documentation.

| Suite | Focus |
| --- | --- |
| Backend | Authentication, database integrity, tenant isolation, project/task permissions, optimistic concurrency, queue recovery, webhook replay |
| Frontend | Authentication client, business rules, components and validation |
| Python | Metrics, CSV validation and service authentication |
| Playwright | Protected navigation, login/session/logout and concurrent API task edits |

Playwright requires the isolated backend and frontend running on ports 5500 and 3500. Dot-source `scripts/test-env.ps1` in each fresh terminal; start backend with `npm run dev` and frontend with `npm run dev -- --port 3500`. In another test terminal:

```powershell
. "$HOME\WorkSphere\scripts\test-env.ps1"
cd "$HOME\WorkSphere\e2e"
npm ci
npx playwright install chromium
npm test
npx playwright show-report
```

Coverage output: `apps/backend/coverage/`, `apps/frontend/coverage/`, `services/analytics/htmlcov/`. Browser traces and logs may contain secrets and should not be published. Actual pass counts and coverage should be recorded from executed tests, not estimates.

## Deployment

### Temporary public HTTPS demonstration (zero additional hosting cost)

Start the local Docker stack, then install the tunnel client if needed:

```powershell
winget install --id Cloudflare.cloudflared -e
```

In a dedicated terminal:

```powershell
cloudflared tunnel --url http://localhost:8080
```

Copy the generated HTTPS address into `deploy/.env` as `PUBLIC_ORIGIN` (no trailing slash or query string). Keep all other secrets unchanged. Recreate the deployment **without** the local HTTP override:

```powershell
cd "$HOME\WorkSphere"
$dc = @('--env-file','deploy/.env','-p','worksphere-container','-f','deploy/compose.yml','-f','deploy/compose.build.yml')
docker compose @dc up -d --wait
docker compose @dc ps -a
```

Open the generated address on another device and verify readiness, login, refresh, task updates and analytics. Keep Docker Desktop, the laptop and the tunnel process running. A restarted tunnel may generate a different address, requiring an updated origin. Stop the tunnel when the demonstration ends. Do not expose database or monitoring ports. This is not permanent cloud hosting or a guaranteed uptime service.

### CI/CD and target cloud deployment

The CI workflow is designed to run tests, type checks, lint checks, dependency audits, image builds and vulnerability scans. The release workflow publishes images to GHCR, records immutable digests, deploys staging and optionally promotes the same digests after configured independent approval. Actual workflow results, reviewer policies and release verification depend on the repository and hosting environment.

The optional Linux deployment design uses an HTTPS host Nginx proxy, Let's Encrypt, restricted SSH, cloud firewall and separate environment secrets. See [deployment architecture](docs/architecture/deployment.md) and [rollback runbook](docs/runbooks/rollback.md). Image rollback requires schema compatibility and does not reverse database migrations.

## Operations and recovery

- PostgreSQL: custom-format `pg_dump` backups, SHA-256 verification, disposable restore drills and independent encrypted backup copies.
- Redis: AOF persistence, named volumes and `noeviction` for queue safety.
- Monitoring templates: Prometheus, Grafana, Blackbox Exporter, Node Exporter and Alertmanager; Loki/Alloy for centralized Linux logs. The Linux host configuration requires adaptation for Docker Desktop on Windows.
- Incident drills: database latency, Redis outage, worker restart, duplicate jobs, email failures, stale task updates and cross-tenant access. Perform disruptions only on isolated staging/test data with the public tunnel stopped.

See [operations runbooks](docs/runbooks/README.md) and [evidence guidelines](docs/evidence/README.md). Monitoring installation, external notifications, restore success and actual recovery time must be verified separately.

## Assessment roadmap

Each assessment has 100 available points (1,500 total). These are requirement and evidence documents, not awarded scores.

| No. | Assessment |
| --- | --- |
| 01 | [Frontend architecture](docs/assessments/assessment-01.md) |
| 02 | [Backend architecture](docs/assessments/assessment-02.md) |
| 03 | [PostgreSQL database design](docs/assessments/assessment-03.md) |
| 04 | [Authentication and authorization](docs/assessments/assessment-04.md) |
| 05 | [Advanced Python processing](docs/assessments/assessment-05.md) |
| 06 | [FastAPI analytics](docs/assessments/assessment-06.md) |
| 07 | [Real-time updates and job queues](docs/assessments/assessment-07.md) |
| 08 | [External integrations](docs/assessments/assessment-08.md) |
| 09 | [Containerization](docs/assessments/assessment-09.md) |
| 10 | [Git and collaboration](docs/assessments/assessment-10.md) |
| 11 | [CI/CD](docs/assessments/assessment-11.md) |
| 12 | [Comprehensive testing](docs/assessments/assessment-12.md) |
| 13 | [API documentation](docs/assessments/assessment-13.md) |
| 14 | [Deployment and operations](docs/assessments/assessment-14.md) |
| 15 | [System design and incident response](docs/assessments/assessment-15.md) |

## Documentation

| Document | Link |
| --- | --- |
| High-level design | [HLD](docs/architecture/HLD.md) |
| Low-level design | [LLD](docs/architecture/LLD.md) |
| Entity relationships | [Database](docs/architecture/database.md) |
| Authentication and task flows | [Sequence diagrams](docs/architecture/sequence-diagrams.md) |
| Actors and permissions | [Use cases](docs/architecture/use-case.md) |
| Data movement | [Data flow](docs/architecture/data-flow.md) |
| Deployment topology | [Deployment](docs/architecture/deployment.md) |
| Incident response | [Runbooks](docs/runbooks/README.md) |
| Remaining release gates | [Hardening](hardening/README.md) |
| Portfolio and presentation | [Portfolio notes](docs/portfolio.md) |

## Known limitations

The project is a production-oriented academic implementation, not a certified production-ready service. Outstanding items include durable per-action workflow claims/checkpoints, historical event-state evaluation, immutable attachment finalization and malware scanning, provider reconciliation, tenant-specific encrypted integration credentials, distributed rate limiting, expanded browser/provider tests, complete API response schemas, application-specific metrics, tested off-host backups and verified staging approvals/rollback. The temporary laptop tunnel is not an independent cloud VM. The default deployment does not provision MinIO or enable live external integrations. No uptime SLA, measured coverage percentage, official assessment score or successful live-provider test is claimed here.

## Contributing

Use feature branches, descriptive commits, pull requests and actual independent reviews where available. Keep secrets and generated artifacts out of Git. Run tests against disposable data, validate migrations, review security scans and document rollback compatibility before merging. CODEOWNERS and branch protection require configuration in GitHub.

## Author

**Prince Pandey** 

Focus areas: backend development, Python analytics, distributed systems, database design, testing and DevOps.

---

WorkSphere demonstrates the integration of full-stack development, data processing, asynchronous systems and operational engineering in one cohesive project.
