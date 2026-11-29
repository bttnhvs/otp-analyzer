# OTP Analyzer

A document-based AI assistant for following OTP Bank shares. Upload OTP Bank's public reports
(quarterly reports, annual reports, investor presentations), ask questions in a chat and get
answers with source citations (document, period, page). Key financial metrics extracted from the
reports are shown on a dashboard.

> Not investment advice. Not affiliated with OTP Bank.

**Status:** early development – authentication (M1), document library (M2) and ingestion (M3) done, chat with citations (M4) next. See [docs/ROADMAP.md](docs/ROADMAP.md).

## What works so far

- Register, log in and log out; the session survives a page reload
- Every API route requires a JWT unless it is explicitly marked public; every page except login and register requires a logged-in user
- Passwords are hashed with argon2 and never returned by the API
- Upload PDF reports with metadata (title, type, year, quarter, language), with a progress bar
- Uploads are checked on the server: PDF signature, 50 MB size limit, daily upload limit per user
- Document list with filters by type, year and quarter, and a status badge per document
- Open a document in the browser's PDF viewer, optionally at a given page (`/documents/:id?page=N`); download or delete it
- Every document query is scoped to its owner; another user's document answers 404
- Uploaded PDFs are processed in the background: text is extracted per page, split into chunks that keep their
  page number, embedded and stored in pgvector
- Scanned PDFs without a text layer end as `FAILED` ("no extractable text"); documents interrupted by a server restart
  are marked `FAILED` on startup
- The document list refreshes itself every few seconds while a document is still being processed

## Tech stack

- **Frontend:** Angular (standalone components, signals, typed reactive forms), Vitest, angular-eslint
- **Backend:** NestJS, Prisma, JWT auth guard, argon2, pdfjs-dist (PDF text), Vitest, oxlint
- **AI:** OpenAI embeddings (`text-embedding-3-small`) and chat model (`gpt-5-mini`) behind provider interfaces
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

AI providers: without further setup the backend uses fake providers (no API key, no cost). Search results are not
meaningful and every chat answer is the same test text. For real results set `EMBEDDING_PROVIDER=openai`,
`EMBEDDING_API_KEY`, `LLM_PROVIDER=openai` and `LLM_API_KEY` in `backend/.env` (the two keys can be the same).

Free alternative for the chat model: Google Gemini's OpenAI-compatible API. Get a key in
[Google AI Studio](https://aistudio.google.com), then set `LLM_PROVIDER=openai` (the value means "OpenAI-compatible
API"), `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`, `LLM_API_KEY` to the Gemini key and
`LLM_CHAT_MODEL` to a Gemini model name from AI Studio.

Open http://localhost:4200 and register an account. The home page shows the backend health status; uploaded PDFs
are stored under `backend/uploads/` (configurable with `UPLOAD_DIR`).

## Scripts

| Command                             | Backend                                                            | Frontend        |
| ----------------------------------- | ------------------------------------------------------------------ | --------------- |
| `npm test`                          | unit tests                                                         | component tests |
| `npm run test:e2e`                  | API e2e tests (\*)                                                 | –               |
| `npm run test:llm`                  | live LLM tests (†)                                                 | –               |
| `npm run import:reports -- <email>` | download and process OTP's public quarterly reports for a user (‡) | –               |
| `npm run lint`                      | oxlint                                                             | angular-eslint  |
| `npm run lint:types`                | type-aware oxlint                                                  | –               |
| `npm run format`                    | Prettier                                                           | Prettier        |

(\*) The e2e tests need the database running. They use a separate `otp_analyzer_test` database, created and
migrated automatically, so they never touch your dev data.

(†) The live tests ask the real chat model a few questions (grounded answer, "not found", investment-advice
refusal in English and Hungarian), so each run costs a few cents. They skip themselves unless `LLM_PROVIDER=openai`.
The other tests use fake models and check the prompt and the handling of the answers instead.

(‡) The report list is in `backend/src/documents/otp-reports.ts` (OTP Bank's English quarterly results reports from
otpgroup.info). The command needs a registered user, skips reports the user already has, and does not count towards
the daily upload limit. Run it while no upload is being processed: like the server, it marks unfinished documents as
interrupted when it starts.

## Documentation

- [docs/SPEC.md](docs/SPEC.md) – product scope and features
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – stack, data model, API, RAG pipeline
- [docs/ROADMAP.md](docs/ROADMAP.md) – milestones and progress
