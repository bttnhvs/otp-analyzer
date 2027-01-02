# Roadmap – OTP Analyzer

About 10 weeks at a few hours per day. Work through the milestones in order.
Each milestone ends in a working, committed state that could be shown in an interview.

Tick items off as they are completed.

## M0 – Project setup (week 1)

- [x] Create repo, `frontend/` (Angular) and `backend/` (NestJS)
- [x] `docker-compose.yml` with PostgreSQL + pgvector; database starts
- [x] Move `CLAUDE.md` to the root and the three spec files to `docs/`
- [x] Root `.gitignore` (`.env`, `uploads/`, `node_modules/`, `dist/`, `.angular/`) before the first commit
- [x] Backend: global `/api` prefix, `ValidationPipe`, `ConfigModule`, `.env.example`
- [x] Backend: `GET /api/health` returns `{ status: 'ok' }`
- [x] Frontend: `proxy.conf.json`, app shell with navigation
- [x] Frontend: home page calls `/api/health` and shows the result
- [x] Linting (oxlint in backend, angular-eslint in frontend), Prettier and Vitest in both apps
- [x] README with run instructions
- [x] GitHub Actions CI: build, test, lint (backend with `npm run lint:types`)

**Done when:** one command starts the database, two start the apps, and the browser shows the backend's health response.

## M1 – Database and authentication (weeks 1–2)

- [x] Prisma installed, `PrismaService`, first migration with `User`
- [x] `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- [x] Password hashing, JWT auth guard applied globally with a `@Public()` decorator for open routes
- [x] Frontend: login and register pages with typed reactive forms
- [x] Frontend: auth store (signals), token interceptor, route guard, logout
- [x] Backend tests: register, login, wrong password, protected route without token

**Done when:** a user can register, log in, reload the page and stay logged in, and log out.

## M2 – Document library (weeks 2–3)

- [x] `Document` model and migration
- [x] `StorageService` (local disk implementation)
- [x] `POST /documents` with file validation (PDF only, size limit)
- [x] `UsageEvent` model; per-user daily upload limit counted from it
- [x] `GET /documents`, `GET /documents/:id`, `GET /documents/:id/file`, `DELETE /documents/:id`
- [x] All queries scoped by `userId`; test that user A cannot access user B's document
- [x] Frontend: document list with filters and status badges
- [x] Frontend: upload dialog with metadata form and progress
- [x] Frontend: PDF viewer that can open at a given page (loads the file as a blob with the auth token, see ARCHITECTURE.md 7)

**Done when:** a user can upload an OTP quarterly report, see it in the list, open it and delete it.

## M3 – Ingestion (weeks 4–5)

- [x] **Spike first:** try 2–3 PDF extraction approaches on one real quarterly report; compare how tables come out; write the result and decision into `docs/ARCHITECTURE.md`
- [x] Per-page text extraction; detect PDFs without a text layer
- [x] Chunking with page numbers; unit tests
- [x] `llm` module with `EmbeddingProvider` interface, one real implementation (dimension <= 2000), one fake for tests
- [x] `Chunk` model, pgvector extension and HNSW index via SQL migration
- [x] Background processing with status transitions and error handling
- [x] On startup, mark interrupted `UPLOADED` / `PROCESSING` documents as `FAILED`
- [x] Frontend: status updates without reload (polling is fine)

**Done when:** an uploaded report reaches `READY` and its chunks with embeddings are in the database.

## M4 – Chat with citations (weeks 6–7)

- [x] `Conversation` and `Message` models
- [x] Retrieval service: vector search with user, status, period and type filters
- [x] `ChatProvider` interface, one real implementation, one fake
- [x] System prompt implementing the product rules (grounded, cited, no advice, period shown)
- [x] `POST /conversations/:id/messages` with SSE streaming and the `citations` event
- [x] Client disconnect aborts the LLM call; question and answer are saved together only when the answer completes
- [x] Citation markers (`[n]`) in answers mapped back to chunks; only referenced chunks are cited; unit tests
- [x] Conversation CRUD endpoints
- [x] Frontend: conversation list, message thread, streaming rendering (`fetch` adds the auth token itself)
- [x] Frontend: citations under each answer; click opens the PDF at the page
- [x] Frontend: error and retry states
- [x] Tests: answer-not-found case, investment-advice refusal, user scoping
- [x] Per-user daily message limit (counted from `UsageEvent`)

**Done when:** a question about a loaded report gets a streamed answer with working page citations.

## M5 – Metrics dashboard (weeks 8–9)

- [x] Metric definitions config (keys, HU/EN names, units, basis)
- [x] `MetricValue` model
- [x] Extraction step in ingestion with JSON output and validation
- [x] `GET /metrics` (user-scoped via `Document`, `granularity` quarter/year, one value per key and period, `value` as number), `PATCH /metrics/:id`
- [x] Frontend: dashboard with a chart per metric, handling missing quarters, quarterly / annual switch
- [x] Frontend: source popover on data points; manual correction
- [x] Spot-check extracted values against the original reports and note accuracy in the README

**Done when:** after loading 8 quarterly reports the dashboard shows the trend of each metric with sources.

## M6 – Polish and deploy (week 10)

- [x] Demo user and seed script with public OTP documents
- [x] Demo user restrictions: no upload, delete or metric correction; stricter message limit
- [x] Scheduled cleanup of demo conversations older than 24 hours
- [x] Permanent disclaimer in the UI (not investment advice, not affiliated with OTP Bank)
- [x] Loading, empty and error states reviewed on every page
- [x] Accessibility pass: keyboard, focus, labels, contrast
- [x] Dockerfile for the backend; deployment of frontend, backend and database
- [x] README: what it is, screenshots, architecture diagram, key decisions and trade-offs, how to run, known limitations
- [x] Short demo video or GIF
- [x] Shared visual design, home page with the latest figures, example questions, conversations named after their first question

**Done when:** a recruiter can open a link, log in as the demo user and try the chat and the dashboard.

## V1.1 – Valuation (v2 backlog item)

Uses the share data printed in the quarterly reports; no market data API (see SPEC.md 3).

- [x] Extract closing share price, EPS and book value per share
- [x] Calculate P/B and P/E (price / EPS of the last four quarters) in the backend, with unit tests
- [x] Frontend: valuation section with a calculator for a share price the user types in; facts only, no buy or sell signal
- [x] Spot-check against the reports and note the accuracy and the P/E method in the README
- [x] Load the reports published after 2026 Q1 (2026 Q2 and Q3)
- [x] Deploy: extract the new metrics and load the new reports in the live demo account

**Done when:** the user sees how today's price compares with the past quarters' P/B and P/E, with sources.

## V1.2 – New visual design

Dark analyst workspace: a menu on the left, the data and the source page next to each other.

- [x] Dark design tokens, self-hosted font, side navigation (top bar on small screens)
- [x] Home: question box, one large chart and a tile with a small trend line for each metric
- [x] Chat: the cited page opens next to the answer
- [x] Metrics, documents and login pages in the new layout
- [x] New README screenshots and demo GIF

**Done when:** every page follows the new design on desktop and on a phone.

## V1.3 – Rules

The user's own conditions on the figures, checked on every visit; facts only (see SPEC.md 5.5).

- [x] Backend: `Rule` table, evaluation with unit tests, `/rules` API with e2e tests
- [x] Frontend: rules section on the metrics page, short summary on the home page
- [x] Example rules in the demo account; README
- [x] Deploy: run the migration on the live database, then push

**Done when:** the user sees which of their own rules are met, with the value, period and price used.

## V1.4 – Installable on a phone (PWA)

The same web app, opened from an icon on the home screen. No native code and no app store.

- [x] Web app manifest and icons: installable, opens without the browser's address bar
- [x] Cited PDF pages readable on a phone (mobile browsers do not show a PDF inside a page reliably)
- [x] Service worker: the app opens fast and says so when there is no connection; data is not cached
- [ ] Try it on a real phone

**Done when:** the app is installed on a phone, and a chat answer's source page can be read there.

## V1.5 – What changed

The newest quarter at a glance, from the extracted metrics; no LLM call until the user asks "Why?".

- [x] Backend: the favourable direction of each metric
- [x] Metrics page: change since the previous quarter and since a year earlier, with sources; one line on the home page
- [x] "Why?" starts a chat question about one change

**Done when:** after loading a new report the user sees in one table what moved, and can ask why.

## V1.6 – Profit by country

Where the group's profit comes from, read from the segment table of the quarterly reports; no LLM call.

- [x] Backend: table parser with a check against the group total, `CountryProfit` table, `GET /metrics/countries`
- [x] Metrics page: the newest quarter by country, with share, changes, source page and the history of one country

**Done when:** after loading a new report the user sees which countries made the profit and how that changed.

## V1.7 – Hungarian interface

- [x] Hungarian and English texts, numbers and page titles; a switch in the header, the browser's language by default
- [x] Messages and country names from the backend in the chosen language
- [x] "Why?" asks in Hungarian, with the English question added, because the reports are in English

**Done when:** every page can be used in Hungarian, and the language is remembered.

## V1.8 – More precise chat search

- [x] Search by words next to the search by meaning, the two lists merged
- [x] The reports of the quarter named in the question come first
- [x] Hungarian questions searched with the English terms of the reports
- [x] Measured before and after on questions with known pages
- [x] The group's main table is always among the sources, so its figures are found

**Done when:** the page with the answer is found more often than with the vector search alone.

## v2 backlog

- Notes on documents
- Queue-based ingestion
- Reranking the chunks found by the search
- Second domain on the same pipeline (personal health documents, private use, local model)

## Job search, in parallel

- Start applying from week 1; do not wait for the project to finish.
- After each milestone, update the README so the repo is always presentable.
- Keep a short list of problems solved and decisions made; these become interview answers.
