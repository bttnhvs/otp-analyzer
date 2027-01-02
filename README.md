# OTP Analyzer

A document-based AI assistant for following OTP Bank shares. Upload OTP Bank's public reports
(quarterly reports, annual reports, investor presentations), ask questions in a chat and get
answers with source citations (document, period, page). Key financial metrics extracted from the
reports are shown on a dashboard.

> Not investment advice. Not affiliated with OTP Bank.

**Live demo:** [otp-analyzer.onrender.com](https://otp-analyzer.onrender.com) – click **Try the demo**, no account
needed. The free server sleeps when idle, so the first request can take about a minute.

![Demo: a question about ROE answered with its source page, a refusal to give investment advice, and the metrics dashboard](docs/images/demo.gif)

**Status:** the MVP is complete and deployed. Ideas for a second version are in [docs/ROADMAP.md](docs/ROADMAP.md).

## What it does

- **Chat with citations.** Answers are streamed and based on excerpts of the uploaded reports. Each source under an answer opens
  the PDF at the cited page. If the reports do not contain the answer, the assistant is instructed to say so; asked
  for investment advice, to decline and offer facts instead.
- **Metrics dashboard.** Ten metrics (profit after tax, ROE, net interest margin, cost/income, risk cost rate,
  CET1, Stage 3 ratio, closing share price, earnings and book value per share) as quarterly or annual charts. Every extracted value keeps its page and the quoted text;
  a wrong value can be corrected by hand. A missing value is a gap, never a zero.
- **What changed.** The newest quarter compared with the quarter before and a year earlier, figure by figure, with the
  source page. *Why?* asks the chat about one change.
- **Profit by country.** Which countries made the group's profit, each country's share, change and history.
- **Hungarian and English.** The whole interface, with a switch in the header.
- **Valuation.** P/B and P/E by quarter, calculated from the share data in the reports, and a calculator that compares
  a share price you type in with the past quarters. Facts only: it never says buy or sell. P/E uses the adjusted
  earnings of the last four quarters, so it differs slightly from the P/E OTP prints.
- **Rules.** Save your own conditions, such as "P/B below 1.5" or "CET1 below 16%", and see which ones are met, with the
  value, its period and source, and the price used. P/B and P/E are checked at the price you type in, or at the closing
  price of the newest report. No notifications: without a live price feed the app cannot know when the price changes.
- **Document library.** Upload PDFs with type and period; they are processed in the background.
- **On a phone.** The site can be installed to the home screen (browser menu → *Add to home screen* or *Install app*) and
  then opens in full screen like an app. The app itself is stored on the phone; the data needs an internet connection.
- **Accounts.** Users only see their own data. A shared, read-only demo account can be seeded with OTP's public
  reports; it can chat within a daily limit.

## Screenshots

![The home page: a question box, how many of the user's rules are met, return on equity in a large chart, and a tile with the latest value and trend of each metric](docs/images/home.png)

| Chat with sources | Metrics dashboard |
| --- | --- |
| ![An answer about ROE with links to the cited pages](docs/images/chat.png) | ![The user's rules with their results, and line charts of the metrics by quarter](docs/images/dashboard.png) |
| **The source of a chart point** | **Document library** |
| ![The ROE chart with the page and quoted text of one value](docs/images/metric-source.png) | ![The list of eleven processed quarterly reports](docs/images/documents.png) |

## How it works

```mermaid
flowchart LR
  UI["Angular app"] -->|"HTTP and SSE"| API["NestJS API"]
  API --> DB[("PostgreSQL + pgvector")]
  API --> FS["PDF files: local disk, or PostgreSQL when deployed"]
  API --> AI["Chat and embedding APIs"]
```

- **After an upload:** extract the text page by page → split into chunks that never cross a page → embed → store in
  pgvector. For quarterly and annual reports, ask the chat model for each metric and validate the answer.
- **For a question:** embed it → find the 12 best chunks of the user's own documents, by meaning and by words → add
  the metrics already extracted from them → stream the answer → map its
  `[n]` markers back to the chunks, so only sources that were really used are listed.

## Key decisions and trade-offs

| Decision                                           | Why                                                                                                                                                           | Cost                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| pgvector instead of a separate vector database     | One database; the vector search can filter by owner and period in the same SQL query                                                                          | Vector queries are raw SQL, outside Prisma's typed API      |
| Chunks never cross a page                          | Every citation has exactly one page number                                                                                                                    | A table continued in the next chunk loses its column header |
| Plain `pdfjs-dist` text extraction                 | Best of the four approaches tried on a real report; no system package                                                                                         | Tables are flattened to lines of text                       |
| Validate extracted metrics in code                 | A number must appear on the cited page and in the quote, and fit a plausible range, or it is stored as missing; units are converted in code, not by the model | A real number from the wrong row or column can still pass   |
| LLM vendors behind interfaces, called with `fetch` | Swappable by configuration; tests use fakes and cost nothing                                                                                                  | Retry and error handling is our own code                    |
| Background work in the server process              | No queue to run for the MVP                                                                                                                                   | A restart marks unfinished documents as failed              |
| Charts as plain SVG                                | No chart library; the points are real elements with keyboard access                                                                                           | Scales and ticks are our own code                           |

## Accuracy of the extracted metrics

The 63 values of the first seven metrics (in the 9 quarterly reports from 2024 Q1 to 2026 Q1) were compared with the group's tables in
the original reports, with `gemini-flash-lite-latest` as the model:

| Version                                                         | Correct | Wrong | Missing |
| --------------------------------------------------------------- | ------- | ----- | ------- |
| Excerpts chosen by similarity search                            | 39      | 17    | 7       |
| First table with the metric's row label, column named in prompt | 63      | 0     | 0       |

The wrong values were real figures from the wrong table: a subsidiary's, or the older methodology's that the 2024
reports show next to the new one. Every subsidiary has the same table, so a similarity search cannot tell them apart.

The share data (closing price, EPS, book value per share) was added later and checked the same way: 27 of 27 correct.
The reports of 2026 Q2 and Q3 were loaded after the tuning, without changing it: 20 of 20 values correct.

## Accuracy of the chat

21 questions (7 metrics in 3 quarters, English and Hungarian) were asked with the same model and compared with the
reports:

| Sources given to the model                          | Correct answers |
| --------------------------------------------------- | --------------- |
| 12 closest chunks                                   | 13 of 21        |
| 12 closest chunks and the extracted metrics         | 21 of 21        |

The cause was the same as above: the search found the tables of the Hungarian business or a subsidiary. This is a small
sample about the seven metrics; questions about other figures still depend on the similarity search alone.

## Tech stack

- **Frontend:** Angular (standalone components, signals, typed reactive forms), pdfjs-dist (PDF pages on phones), Vitest, angular-eslint
- **Backend:** NestJS, Prisma, JWT auth guard, argon2, pdfjs-dist (PDF text), Vitest, oxlint
- **AI:** any OpenAI-compatible chat and embedding API; model defaults `gpt-5-mini` and `text-embedding-3-small` (without API keys: fake providers)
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

Open http://localhost:4200 and register an account. The home page shows the latest figures of your reports;
uploaded PDFs are stored under `backend/uploads/` (configurable with `UPLOAD_DIR`).

## Scripts

| Command                              | Backend                                                                   | Frontend        |
| ------------------------------------ | ------------------------------------------------------------------------- | --------------- |
| `npm test`                           | unit tests                                                                | component tests |
| `npm run test:e2e`                   | API e2e tests (\*)                                                        | –               |
| `npm run test:llm`                   | live LLM tests (†)                                                        | –               |
| `npm run import:reports -- <email>`  | download and process OTP's public quarterly reports for a user (‡)        | –               |
| `npm run extract:metrics -- <email>` | extract the metrics of a user's documents again, or only the metric keys given after the email; keeps manual corrections | –               |
| `npm run extract:countries -- <email>` | read the profit by country from a user's quarterly reports again; no LLM call | –               |
| `npm run seed:demo`                  | create the demo user, its example rules, and load the public reports (§)                    | –               |
| `npm run lint`                       | oxlint                                                                    | angular-eslint  |
| `npm run lint:types`                 | type-aware oxlint                                                         | –               |
| `npm run format`                     | Prettier                                                                  | Prettier        |

(\*) The e2e tests need the database running. They use a separate `otp_analyzer_test` database, created and
migrated automatically, so they never touch your dev data.

(†) The live tests ask the real chat model a few questions (grounded answer, "not found", investment-advice
refusal in English and Hungarian), so each run costs a few cents. They skip themselves unless `LLM_PROVIDER=openai`.
The other tests use fake models and check the prompt and the handling of the answers instead.

(‡) The report list is in `backend/src/documents/otp-reports.ts` (OTP Bank's English quarterly results reports from
otpgroup.info). The command needs a registered user, skips reports the user already has, and does not count towards
the daily upload limit. Run it while no upload is being processed: like the server, it marks unfinished documents as
interrupted when it starts.

(§) Set `DEMO_PASSWORD` (and optionally `DEMO_EMAIL`) in `backend/.env` first. With real providers configured, this
makes paid API calls; with the fake ones the search results and metrics are not meaningful.

## Docker image of the backend

```bash
cd backend
docker build -t otp-analyzer-backend .                    # the app
docker build --target migrate -t otp-analyzer-migrate .   # applies the database migrations and exits
```

Both are configured with environment variables (`.env.example`). Inside a container `localhost` is the container
itself, so `DATABASE_URL` needs the database's real host. Mount a volume at `/app/uploads`, writable by the `node`
user; otherwise the uploaded PDFs are lost with the container.

## Deployment

The free deployment (Render + Neon, `render.yaml`) is described step by step in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Known limitations

- The extraction was checked and tuned on OTP's English quarterly reports, so its accuracy on other reports, such as annual or
  Hungarian ones, is not known. Check values against the source.
- The validation cannot detect a figure taken from the wrong row or column of a table.
- The rules for the assistant (grounded answers, no advice) are prompt instructions; they are tested, but a model
  can still break them.
- Scanned PDFs without a text layer are not supported.
- The same report in two languages can fill the search results with near-duplicates.
- The demo account is shared: visitors see each other's conversations (deleted after 24 hours) and share one daily
  message limit.
- Processing runs inside one server process, without a queue; a restart interrupts it.
- The deployed app stores the PDFs in the database, because the free server loses its disk on every restart. That is fine
  for a few reports, not for many.

## Documentation

- [docs/SPEC.md](docs/SPEC.md) – product scope and features
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – stack, data model, API, RAG pipeline
- [docs/ROADMAP.md](docs/ROADMAP.md) – milestones and progress
