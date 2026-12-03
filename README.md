# Sales CRM (multi-tenant SaaS)

Node.js (Express) + React + PostgreSQL, one Docker image. Each company (tenant) has its own
leads, users, roles, pipeline and integrations; isolation is enforced by PostgreSQL Row-Level Security.

## What is built (phase 1)

- Company signup, login (JWT), users, roles with editable permissions
- Leads, kanban pipeline with custom stages, assignment, notes timeline
- "Own leads only" visibility for agents (`leads.view_all` permission)
- Meta webhook endpoint (`/api/webhooks/meta`): verification handshake, signature check, durable storage
- Docker deployment, nightly DB backup, one-command update

## Roadmap

2. WhatsApp: Embedded Signup incl. Business-app coexistence, shared inbox, templates, 24h window
3. Meta Lead Ads, Messenger, Instagram DM
4. Tasks/reminders, reports and dashboards
5. Plans, subscriptions, platform super-admin

See [docs/whatsapp.md](docs/whatsapp.md) for the Meta requirements that should be started now.

## Run locally

```bash
cp .env.example .env        # set POSTGRES_PASSWORD and JWT_SECRET
docker compose up -d --build
# open http://localhost:4100
```

Development without Docker: `cd server && npm i && npm run dev` (needs `DATABASE_URL`, `JWT_SECRET`),
and `cd client && npm i && npm run dev`.

Tests (need a PostgreSQL in `DATABASE_URL`): `cd server && npm test`.

## Deploy to a Linux server

First time, on the server as root:

```bash
curl -fsSLO https://raw.githubusercontent.com/<owner>/<repo>/main/deploy/server-setup.sh
REPO_URL=https://github.com/<owner>/<repo>.git bash server-setup.sh
```

Every update afterwards, from Windows PowerShell in the project folder:

```powershell
.\deploy.ps1 "what changed"
```

It commits, pushes to GitHub, then runs `deploy/update.sh` on the server over SSH.
