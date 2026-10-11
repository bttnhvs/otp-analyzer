# Roadmap – OTP Analyzer

About 10 weeks at a few hours per day. Work through the milestones in order.
Each milestone ends in a working, committed state that could be shown in an interview.

Tick items off as they are completed.

## M0 – Project setup (week 1)

- [ ] Create repo, `frontend/` (Angular) and `backend/` (NestJS)
- [x] `docker-compose.yml` with PostgreSQL + pgvector; database starts
- [x] Move `CLAUDE.md` to the root and the three spec files to `docs/`
- [x] Root `.gitignore` (`.env`, `uploads/`, `node_modules/`, `dist/`, `.angular/`) before the first commit
- [x] Backend: global `/api` prefix, `ValidationPipe`, `ConfigModule`, `.env.example`
- [x] Backend: `GET /api/health` returns `{ status: 'ok' }`
- [ ] Frontend: `proxy.conf.json`, app shell with navigation
- [ ] Frontend: home page calls `/api/health` and shows the result
- [ ] Linting (oxlint in backend, angular-eslint in frontend), Prettier and Vitest in both apps
- [ ] README with run instructions
- [ ] GitHub Actions CI: build, test, lint (backend with `npm run lint:types`, which Windows Smart App Control blocks locally)

**Done when:** one command starts the database, two start the apps, and the browser shows the backend's health response.

## M1 – Database and authentication (weeks 1–2)

- [ ] Prisma installed, `PrismaService`, first migration with `User`
- [ ] `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- [ ] Password hashing, JWT strategy, auth guard applied globally with a `@Public()` decorator for open routes
- [ ] Frontend: login and register pages with typed reactive forms
- [ ] Frontend: auth store (signals), token interceptor, route guard, logout
- [ ] Backend tests: register, login, wrong password, protected route without token

**Done when:** a user can register, log in, reload the page and stay logged in, and log out.

## M2 – Document library (weeks 2–3)

- [ ] `Document` model and migration
- [ ] `StorageService` (local disk implementation)
- [ ] `POST /documents` with file validation (PDF only, size limit)
- [ ] `UsageEvent` model; per-user daily upload limit counted from it
- [ ] `GET /documents`, `GET /documents/:id`, `GET /documents/:id/file`, `DELETE /documents/:id`
- [ ] All queries scoped by `userId`; test that user A cannot access user B's document
- [ ] Frontend: document list with filters and status badges
- [ ] Frontend: upload dialog with metadata form and progress
- [ ] Frontend: PDF viewer that can open at a given page (loads the file as a blob with the auth token, see ARCHITECTURE.md 7)

**Done when:** a user can upload an OTP quarterly report, see it in the list, open it and delete it.

## M3 – Ingestion (weeks 4–5)

- [ ] **Spike first:** try 2–3 PDF extraction approaches on one real quarterly report; compare how tables come out; write the result and decision into `docs/ARCHITECTURE.md`
- [ ] Per-page text extraction; detect PDFs without a text layer
- [ ] Chunking with page numbers; unit tests
- [ ] `llm` module with `EmbeddingProvider` interface, one real implementation (dimension <= 2000), one fake for tests
- [ ] `Chunk` model, pgvector extension and HNSW index via SQL migration
- [ ] Background processing with status transitions and error handling
- [ ] On startup, mark interrupted `UPLOADED` / `PROCESSING` documents as `FAILED`
- [ ] Frontend: status updates without reload (polling is fine)

**Done when:** an uploaded report reaches `READY` and its chunks with embeddings are in the database.

## M4 – Chat with citations (weeks 6–7)

- [ ] `Conversation` and `Message` models
- [ ] Retrieval service: vector search with user, status, period and type filters
- [ ] `ChatProvider` interface, one real implementation, one fake
- [ ] System prompt implementing the product rules (grounded, cited, no advice, period shown)
- [ ] `POST /conversations/:id/messages` with SSE streaming and the `citations` event
- [ ] Client disconnect aborts the LLM call; question and answer are saved together only when the answer completes
- [ ] Citation markers (`[n]`) in answers mapped back to chunks; only referenced chunks are cited; unit tests
- [ ] Conversation CRUD endpoints
- [ ] Frontend: conversation list, message thread, streaming rendering (`fetch` adds the auth token itself)
- [ ] Frontend: citations under each answer; click opens the PDF at the page
- [ ] Frontend: error and retry states
- [ ] Tests: answer-not-found case, investment-advice refusal, user scoping
- [ ] Per-user daily message limit (counted from `UsageEvent`)

**Done when:** a question about a loaded report gets a streamed answer with working page citations.

## M5 – Metrics dashboard (weeks 8–9)

- [ ] Metric definitions config (keys, HU/EN names, units, basis)
- [ ] `MetricValue` model
- [ ] Extraction step in ingestion with JSON output and validation
- [ ] `GET /metrics` (user-scoped via `Document`, `granularity` quarter/year, one value per key and period, `value` as number), `PATCH /metrics/:id`
- [ ] Frontend: dashboard with a chart per metric, handling missing quarters, quarterly / annual switch
- [ ] Frontend: source popover on data points; manual correction
- [ ] Spot-check extracted values against the original reports and note accuracy in the README

**Done when:** after loading 8 quarterly reports the dashboard shows the trend of each metric with sources.

## M6 – Polish and deploy (week 10)

- [ ] Demo user and seed script with public OTP documents
- [ ] Demo user restrictions: no upload, delete or metric correction; stricter message limit
- [ ] Scheduled cleanup of demo conversations older than 24 hours
- [ ] Permanent disclaimer in the UI (not investment advice, not affiliated with OTP Bank)
- [ ] Loading, empty and error states reviewed on every page
- [ ] Accessibility pass: keyboard, focus, labels, contrast
- [ ] Dockerfile for the backend; deployment of frontend, backend and database
- [ ] README: what it is, screenshots, architecture diagram, key decisions and trade-offs, how to run, known limitations
- [ ] Short demo video or GIF

**Done when:** a recruiter can open a link, log in as the demo user and try the chat and the dashboard.

## v2 backlog

- Quarter-over-quarter change summary on upload
- Country / subsidiary breakdown
- Notes on documents
- Share price and valuation ratios
- Queue-based ingestion
- Hybrid search (keyword + vector) and reranking
- i18n (Hungarian / English UI)
- Second domain on the same pipeline (personal health documents, private use, local model)

## Job search, in parallel

- Start applying from week 1; do not wait for the project to finish.
- After each milestone, update the README so the repo is always presentable.
- Keep a short list of problems solved and decisions made; these become interview answers.
