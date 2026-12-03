# SettlementLens

> **Every transaction accounted for.**  
> A production-grade Financial Technology & Payment Reconciliation SaaS for D2C brands, e-commerce merchants, and finance teams.

---

## 1. Problem Statement & Solution

E-commerce and D2C businesses collect payments across multiple gateways and banking channels. Order management ledgers, payment gateway transaction reports, refund logs, gateway fee deductions, and bank settlement credits routinely drift out of sync—leaving finance teams stuck manually comparing CSV/Excel spreadsheets to find missing payouts, fee overcharges, duplicate captures, or delayed settlements.

**SettlementLens** automates the entire workflow without requiring paid banking or payment gateway API keys:
1. **Multi-Source CSV & Excel Import**: 10-step guided upload, format detection, preview, column mapping, type validation, error reporting (never silently discarding invalid rows), and import history.
2. **Deterministic-First Reconciliation Engine**: Matches `Orders → Gateway Transactions → Bank Settlements → Refunds` using integer minor-unit (`paise`) arithmetic, transparent confidence scoring, and idempotent re-runs.
3. **10-Category Discrepancy Detection & Investigation Workspace**: Identifies missing payments, missing bank settlements, duplicate transactions, amount mismatches, unexpected gateway fees, partial settlements, delayed settlements, refund mismatches, unmatched bank credits, and unknown transactions—with team assignment, internal notes, evidence attachments, and audit trails.

---

## 2. System Architecture

```mermaid
flowchart LR
  User["Finance Team Browser (Next.js App Router)"] -->|HTTP-only Cookie JWT + x-workspace-id| API["Express.js REST API (TypeScript)"]
  API --> Auth["Auth & RBAC Middleware (Owner / Admin / Analyst / Viewer)"]
  API --> Importer["CSV/XLSX Parser & Validator (PapaParse + SheetJS)"]
  API --> Engine["Reconciliation & Discrepancy Engine (Integer Paise Math)"]
  API --> Analytics["Aggregation & CSV Export Service"]
  Auth --> DB[(MongoDB / Mongoose)]
  Importer --> DB
  Engine --> DB
  Analytics --> DB
```

---

## 3. Tech Stack

- **Frontend**: Next.js 14 (App Router), TypeScript, Tailwind CSS, Lucide Icons, Recharts, TanStack Query, React Hook Form, Zod, Day.js
- **Backend**: Node.js, Express.js, TypeScript, Mongoose, Zod, PapaParse, SheetJS (`xlsx`), Multer, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-rate-limit`
- **Database**: MongoDB (Atlas / Local / Docker, with optional `USE_IN_MEMORY_DB=true` for zero-setup local evaluation)
- **Testing**: Jest, Supertest, `mongodb-memory-server`

---

## 4. Database Design (Mongoose Schemas)

All financial records are workspace-isolated (`workspaceId` indexed) and store monetary amounts strictly as integer minor units (`paise`, where `₹1.00 = 100 paise`):

- **Identity & Access**: `User`, `Workspace` (with reconciliation tolerances, `expectedSettlementDays`, `expectedGatewayFeeBps`, `gstOnFeeBps`), `WorkspaceMember` (`owner`, `admin`, `analyst`, `viewer`)
- **Ledgers**: `Order`, `GatewayTransaction`, `BankTransaction`, `Refund`, `ImportJob`
- **Reconciliation & Governance**: `ReconciliationRun`, `ReconciliationMatch` (with `confidenceScore` and factor `evidence`), `Discrepancy`, `InvestigationNote`, `Settlement`, `AuditLog`

---

## 5. API Reference

| Domain | Endpoints |
| :--- | :--- |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| **Workspaces** | `GET /api/workspaces`, `POST /api/workspaces`, `GET /api/workspaces/current`, `PATCH /api/workspaces/current`, `GET/POST/PATCH/DELETE /api/workspaces/members` |
| **Imports** | `POST /api/imports`, `GET /api/imports`, `GET /api/imports/:id`, `POST /api/imports/:id/validate`, `POST /api/imports/:id/confirm` |
| **Transactions** | `GET /api/orders`, `GET /api/gateway-transactions`, `GET /api/bank-transactions`, `GET /api/refunds` (supports `?export=csv`) |
| **Reconciliation** | `POST /api/reconciliation/run`, `GET /api/reconciliation/runs`, `GET /api/reconciliation/runs/:id`, `GET /api/reconciliation/matches`, `PATCH /api/reconciliation/matches/:id` |
| **Discrepancies** | `GET /api/discrepancies`, `GET /api/discrepancies/:id`, `PATCH /api/discrepancies/:id`, `POST /api/discrepancies/:id/notes` |
| **Settlements** | `GET /api/settlements`, `GET /api/settlements/:id` |
| **Analytics & Audit** | `GET /api/analytics/overview`, `GET /api/analytics/trends`, `GET /api/audit-logs` |
| **Demo & Samples** | `GET /api/samples/download/:type`, `POST /api/samples/demo-session` |

---

## 6. Setup & Running Locally

### Prerequisites
- Node.js 20+ (tested on Node 22)
- MongoDB 7+ (local or MongoDB Atlas), **or** set `USE_IN_MEMORY_DB=true` in `server/.env` to run with an in-process MongoDB instance.

### 1. Backend Setup
```bash
cd server
cp .env.example .env
npm install
# Optional: seed demo workspace into MONGO_URI
npm run seed
npm run dev
```

### 2. Frontend Setup
```bash
cd client
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

### 3. Docker Compose (Full Stack + MongoDB)
```bash
docker compose up --build
```

---

## 7. Demo Credentials & Sample Datasets

- **One-Click Demo**: Click **"Explore Live Demo Workspace"** on the landing page or login page.
- **Demo Credentials**:
  - Email: `finance.demo@kaverihome.in`
  - Password: `DemoUser@2026`
- **Sample CSVs**: Located in [`docs/samples/`](./docs/samples/) (`orders.csv`, `gateway_transactions.csv`, `bank_statements.csv`, `refunds.csv`) and downloadable directly from `/imports`. All sample records represent fictional D2C brand *Kaveri Home Goods Pvt Ltd* in INR.

---

## 8. Testing, Linting & Production Build

```bash
# Backend tests, typecheck & lint
cd server
npm run typecheck
npm run lint
npm test

# Frontend typecheck, lint & production build
cd client
npm run typecheck
npm run lint
npm run build
```

---

## 9. Known Limitations

- File uploads are processed in memory up to `MAX_UPLOAD_MB` (default 10 MB); multi-hundred-MB streaming imports would require object storage + background worker queues.
- Reconciliation currently matches 1:1 per transaction chain (does not automatically split a single consolidated batch payout across multiple orders unless individual settlement rows are exported from the gateway).
- Workspace invitations add existing registered users by email rather than sending outbound SMTP emails.
