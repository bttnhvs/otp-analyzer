# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

**OTP Analyzer** is a portfolio project: a document-based AI assistant for following OTP Bank shares.
The user uploads OTP Bank's public reports (quarterly reports, annual reports, investor presentations),
asks questions in a chat, and gets answers with source citations (document, period, page).
Key financial metrics are extracted from the reports and shown on a dashboard.

Full details live in `docs/`:

- `docs/SPEC.md` – product scope, features, acceptance criteria
- `docs/ARCHITECTURE.md` – stack, data model, API, RAG pipeline
- `docs/ROADMAP.md` – milestones and task checklist (keep it updated)

Read the relevant doc before starting a task. If a task conflicts with the docs, ask before deviating.

## About the developer

- Angular developer with 4 years of experience, returning after a one-year break.
- **No backend experience yet.** NestJS, PostgreSQL, Prisma, Docker and auth are being learned through this project.
- Communicate with the developer **in Hungarian**. Code, comments, commit messages and docs stay in **English**.

How to work with them:

- On the backend, explain *why*, not only *what*: briefly name the concept (e.g. DTO, guard, migration) the first time it appears.
- Work in small steps. One feature slice per change; do not generate large amounts of code across many files at once.
- On the frontend, assume expertise, but use the modern APIs listed below even where older patterns would be familiar.
- The developer must be able to explain every line in an interview. Prefer simple, readable solutions over clever ones.

## Repository layout

```
otp-analyzer/
├── frontend/            Angular app
├── backend/             NestJS app
│   └── prisma/          schema.prisma, migrations, seed
├── docs/                SPEC.md, ARCHITECTURE.md, ROADMAP.md
├── docker-compose.yml   PostgreSQL + pgvector
├── CLAUDE.md
└── README.md
```

## Commands

```bash
# Database
docker compose up -d

# Backend (http://localhost:3000, all routes under /api)
cd backend
npm run start:dev
npm run test
npm run lint
npx prisma migrate dev --name <name>
npx prisma studio

# Frontend (http://localhost:4200, /api proxied to :3000)
cd frontend
npm start
npm test
npm run lint
```

## Frontend conventions (Angular, latest stable)

- Standalone components only, no NgModules.
- Signals for state (`signal`, `computed`, `effect`, `input()`, `output()`, `model()`); use RxJS only where streams genuinely fit (HTTP, SSE).
- Built-in control flow (`@if`, `@for`, `@switch`); no `*ngIf` / `*ngFor`.
- `inject()` instead of constructor injection.
- `ChangeDetectionStrategy.OnPush` everywhere; aim for zoneless.
- Lazy-loaded feature routes: `auth`, `documents`, `chat`, `dashboard`.
- Functional guards and interceptors (auth token, error handling).
- Typed reactive forms.
- Feature folder structure: `src/app/features/<feature>/`, shared code in `src/app/core/` and `src/app/shared/`.
- API types mirror backend DTOs; keep them in `src/app/core/api/`.

## Backend conventions (NestJS)

- One module per feature: `auth`, `users`, `documents`, `ingestion`, `chat`, `metrics`, `llm`, `health`.
- Controllers stay thin; business logic lives in services.
- Validate every input with DTO classes (`class-validator`) and a global `ValidationPipe` (`whitelist: true`).
- Configuration through `@nestjs/config`; never read `process.env` directly outside the config layer.
- All database access through Prisma. Vector similarity queries use `prisma.$queryRaw` (see ARCHITECTURE.md).
- Every query on user-owned data filters by `userId`. A user must never see another user's documents or chats.
- LLM and embedding calls go through the provider interfaces in the `llm` module. No direct SDK calls elsewhere.
- Throw Nest HTTP exceptions; no raw error strings. A global exception filter shapes the error response.

## Product rules (must hold in all AI features)

1. **No investment advice.** The assistant explains, summarizes and compares what the documents say. It never recommends buying, selling or holding. Questions like "should I buy?" get a polite refusal plus an offer to show relevant facts.
2. **Grounded answers only.** Answers are based on retrieved chunks. If the retrieved context does not contain the answer, say so. Never guess numbers.
3. **Citations are mandatory.** Every answer lists its sources: document title, period, page number.
4. **Show the period.** Any number in an answer states which reporting period it belongs to.
5. **Extracted metrics keep their evidence.** Each stored metric value has a source page and the original text snippet.

## Security and data

- Never commit secrets. `.env` files are git-ignored; keep `.env.example` up to date.
- Passwords are hashed (argon2 or bcrypt); never logged.
- Demo data uses only publicly available OTP Bank documents.
- Per-user limits on uploads and chat messages to cap LLM cost.

## Testing

- Backend: unit tests for services with logic (chunking, retrieval, metric parsing, auth); e2e tests for the main API flows.
- Frontend: component tests for non-trivial components; do not test framework behavior.
- The "no investment advice" and "answer not found" behaviors have explicit tests.

## Git

- Small commits, Conventional Commits format (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`).
- Do not commit or push unless asked.
- Tick off finished items in `docs/ROADMAP.md` in the same change that completes them.

## Do not

- Do not add libraries without saying why and asking first.
- Do not introduce NgRx or another state library; signals and services are enough here.
- Do not build features outside the current milestone.
- Do not rewrite working code for style reasons while doing another task.
