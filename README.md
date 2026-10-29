# OTP Analyzer

A document-based AI assistant for following OTP Bank shares. Upload OTP Bank's public reports
(quarterly reports, annual reports, investor presentations), ask questions in a chat and get
answers with source citations (document, period, page). Key financial metrics extracted from the
reports are shown on a dashboard.

> Not investment advice. Not affiliated with OTP Bank.

**Status:** early development – project setup (M0) done, database and authentication (M1) next. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Tech stack

- **Frontend:** Angular (standalone components, signals), Vitest, angular-eslint
- **Backend:** NestJS, Vitest, oxlint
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
npm run start:dev

# 3. Frontend – http://localhost:4200, /api is proxied to the backend
cd frontend
npm install
npm start
```

Open http://localhost:4200. The home page shows the backend health status.

## Scripts

| Command              | Backend           | Frontend        |
| -------------------- | ----------------- | --------------- |
| `npm test`           | unit tests        | component tests |
| `npm run test:e2e`   | API e2e tests     | –               |
| `npm run lint`       | oxlint            | angular-eslint  |
| `npm run lint:types` | type-aware oxlint | –               |
| `npm run format`     | Prettier          | Prettier        |

## Documentation

- [docs/SPEC.md](docs/SPEC.md) – product scope and features
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – stack, data model, API, RAG pipeline
- [docs/ROADMAP.md](docs/ROADMAP.md) – milestones and progress
