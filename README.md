# OTP Analyzer

A document-based AI assistant for following OTP Bank shares. Upload OTP Bank's public reports
(quarterly reports, annual reports, investor presentations), ask questions in a chat and get
answers with source citations (document, period, page). Key financial metrics extracted from the
reports are shown on a dashboard.

> Not investment advice. Not affiliated with OTP Bank.

**Status:** early development – authentication (M1) done, document library (M2) next. See [docs/ROADMAP.md](docs/ROADMAP.md).

## What works so far

- Register, log in and log out; the session survives a page reload
- Every API route requires a JWT unless it is explicitly marked public; every page except login and register requires a logged-in user
- Passwords are hashed with argon2 and never returned by the API

## Tech stack

- **Frontend:** Angular (standalone components, signals, typed reactive forms), Vitest, angular-eslint
- **Backend:** NestJS, Prisma, JWT auth guard, argon2, Vitest, oxlint
- **Database:** PostgreSQL with pgvector (Docker)

## Prerequisites

- Node.js 24
- Docker with Docker Compose

## Running locally

```bash
# 1. Database (PostgreSQL + pgvector)
docker compose up -d

# 2. Backend – http://localhost:3000, all routes under /api
cd backend
cp .env.example .env   # then set JWT_SECRET, e.g. openssl rand -base64 48
npm install
npx prisma generate
npx prisma migrate dev  # creates the tables
npm run start:dev

# 3. Frontend – http://localhost:4200, /api is proxied to the backend
cd frontend
npm install
npm start
```

Open http://localhost:4200 and register an account. The home page shows the backend health status.

## Scripts

| Command              | Backend            | Frontend        |
| -------------------- | ------------------ | --------------- |
| `npm test`           | unit tests         | component tests |
| `npm run test:e2e`   | API e2e tests (\*) | –               |
| `npm run lint`       | oxlint             | angular-eslint  |
| `npm run lint:types` | type-aware oxlint  | –               |
| `npm run format`     | Prettier           | Prettier        |

(\*) The e2e tests need the database running. They use a separate `otp_analyzer_test` database, created and
migrated automatically, so they never touch your dev data.

## Documentation

- [docs/SPEC.md](docs/SPEC.md) – product scope and features
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – stack, data model, API, RAG pipeline
- [docs/ROADMAP.md](docs/ROADMAP.md) – milestones and progress
