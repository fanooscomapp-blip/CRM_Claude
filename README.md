# Sales CRM (multi-tenant SaaS)

Node.js (Express) + React + PostgreSQL, one Docker image. Each company (tenant) has its own
leads, users, roles, pipeline and integrations; isolation is enforced by PostgreSQL Row-Level Security.

## What is built (phase 1)

- Company signup (pending until a platform admin approves it), login (JWT), users, roles with editable permissions
- Platform super admin: approve/suspend companies, plans with user/lead limits and feature flags
- Arabic and English UI (RTL/LTR)
- Leads: kanban pipeline, table view with filters and Excel (CSV) export, sources, expected close, lost reason
- Stage management (rename, reorder, won/lost type, delete), activity timeline (notes, calls, meetings + automatic history)
- Contacts and companies as their own records (one person, many deals; a phone number identifies a contact), CSV import with duplicate detection
- Team hierarchy: each user reports to a manager; roles see their own records, their team (any depth) or the whole company; assignment limited to what you can see
- Products and quotes: catalogue, quotes on a deal with line discounts, total discount and tax (computed on the server), per-company numbering, printable sheet, acceptance updates the deal value
- Lead distribution: manual or automatic (round robin / fewest open deals), per-source pools, staff availability switch and leave dates
- Team invitations by email (the user chooses their own password); SMTP configured by the super admin in the UI
- Custom fields on deals and contacts; multiple pipelines
- WhatsApp inbox (Cloud API): manual connection per company, receive/send, delivery status, 24-hour window with template fallback, template list/create, new chats become leads, mobile-app echoes shown
- In-app notifications: lead assigned, task assigned, task due reminders
- Tasks and meetings with a calendar, dashboard, password change / reset by email (needs SMTP_* in .env)
- "Own leads only" visibility for agents (`leads.view_all` permission)
- Meta webhook endpoint (`/api/webhooks/meta`): verification handshake, signature check, durable storage
- Docker deployment, nightly DB backup, one-command update

## Roadmap

2. Automation, sending attachments, Meta Lead Ads
3. WhatsApp: Embedded Signup incl. Business-app coexistence, shared inbox, templates, 24h window
3. Meta Lead Ads, Messenger, Instagram DM
4. Tasks/reminders, reports and dashboards
5. Online payment and self-service plan upgrades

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
bash <(curl -fsSL https://raw.githubusercontent.com/fanooscomapp-blip/CRM_claude/main/deploy/server-setup.sh)
```

Create the platform super admin (once), on the server:

```bash
cd /opt/sales-crm && docker compose exec app node src/cli/create-superadmin.js you@example.com
```

Every update afterwards, from Windows PowerShell in the project folder:

```powershell
.\deploy.ps1 "what changed"
```

It commits, pushes to GitHub, then runs `deploy/update.sh` on the server over SSH.
