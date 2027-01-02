# Architecture – OTP Analyzer

## 1. Overview

```
Angular SPA  ──HTTP/SSE──►  NestJS API  ──►  PostgreSQL + pgvector
                               │
                               ├──►  File storage (local disk, or a table in PostgreSQL)
                               └──►  LLM provider (chat + embeddings)
```

| Layer | Choice |
| --- | --- |
| Frontend | Angular (latest stable), standalone, signals, SCSS |
| Backend | NestJS, TypeScript |
| ORM | Prisma |
| Database | PostgreSQL with the `pgvector` extension |
| Auth | JWT access token, password hashing with argon2 |
| AI | Multilingual embedding model + chat model, behind provider interfaces |
| Dev infra | Docker Compose for the database |

The LLM and embedding vendors are **not fixed** in the design. They are chosen through
environment variables and accessed only through the interfaces in section 6.

## 2. Backend modules

| Module | Responsibility |
| --- | --- |
| `health` | `GET /api/health` |
| `auth` | Register, login, JWT auth guard (no Passport) |
| `users` | User lookup, usage limits |
| `documents` | Upload, list, get, delete, serve file |
| `ingestion` | PDF text extraction, chunking, embedding, status updates |
| `chat` | Conversations, retrieval, prompt building, streaming answers |
| `metrics` | Metric extraction, storage, query, manual correction |
| `rules` | The user's own conditions on the figures, checked on every read |
| `llm` | `ChatProvider` and `EmbeddingProvider` interfaces and implementations |
| `prisma` | `PrismaService` shared by all modules |

Global setup in `main.ts`: prefix `api`, `ValidationPipe({ whitelist: true, transform: true })`,
exception filter, CORS for the frontend origin.

## 3. Data model

Prisma schema outline (field lists are the contract; exact syntax is written during implementation).

```prisma
enum DocumentType   { QUARTERLY_REPORT ANNUAL_REPORT INVESTOR_PRESENTATION ANNOUNCEMENT OTHER }
enum DocumentStatus { UPLOADED PROCESSING READY FAILED }
enum MessageRole    { USER ASSISTANT }
enum UsageKind      { CHAT_MESSAGE DOCUMENT_UPLOAD }
enum RuleCondition  { BELOW ABOVE }

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String
  isDemo       Boolean  @default(false)
  createdAt    DateTime @default(now())
}

model Document {
  id            String         @id @default(uuid())
  userId        String
  title         String
  type          DocumentType
  periodYear    Int
  periodQuarter Int?           // 1-4, null for annual
  language      String         // "hu" | "en"
  fileName      String
  storagePath   String
  pageCount     Int?
  status        DocumentStatus @default(UPLOADED)
  errorMessage  String?
  createdAt     DateTime       @default(now())
}

// Only used when STORAGE_DRIVER=database; Document.storagePath holds the key.
model StoredFile {
  key       String   @id
  data      Bytes    // bytea
  createdAt DateTime @default(now())
}

model Chunk {
  id         String @id @default(uuid())
  documentId String
  pageNumber Int
  chunkIndex Int
  content    String
  embedding  Unsupported("vector(N)")   // N = dimension of the chosen embedding model
}

model Conversation {
  id        String   @id @default(uuid())
  userId    String
  title     String
  createdAt DateTime @default(now())
}

model Message {
  id             String      @id @default(uuid())
  conversationId String
  role           MessageRole
  content        String
  citations      Json?       // [{ marker, documentId, title, periodYear, periodQuarter, pageNumber, snippet }]
  createdAt      DateTime    @default(now())
}

model CountryProfit {
  id            String  @id @default(uuid())
  documentId    String
  country       String  // e.g. "BULGARIA"; "OTHER" = all companies that are not a country's bank
  value         Decimal @db.Decimal(12, 4) // HUF bn, for the quarter alone
  sourcePage    Int
  sourceSnippet String

  @@unique([documentId, country])
}

model MetricValue {
  id            String   @id @default(uuid())
  documentId    String
  key           String   // e.g. "ROE", see SPEC.md 5.4
  value         Decimal? @db.Decimal(12, 4) // exact decimal; null = not found in the document
  unit          String
  sourcePage    Int?
  sourceSnippet String?
  manuallyEdited Boolean @default(false)

  @@unique([documentId, key])
}

model UsageEvent {
  id        String    @id @default(uuid())
  userId    String
  kind      UsageKind
  createdAt DateTime  @default(now())
}

model Rule {
  id        String        @id @default(uuid())
  userId    String
  subject   String        // PRICE_TO_BOOK, PRICE_TO_EARNINGS or a metric key
  condition RuleCondition
  threshold Decimal       // in the subject's unit
  createdAt DateTime      @default(now())
}
```

Notes:

- Deleting a `Document` cascades to its `Chunk`, `MetricValue` and `CountryProfit` rows; deleting a `Conversation` cascades to its `Message` rows.
- Indexes: `Document(userId, periodYear, periodQuarter)`, `Chunk(documentId)`, `Conversation(userId, createdAt)`, `Message(conversationId, createdAt)`, `UsageEvent(userId, kind, createdAt)`, `Rule(userId, createdAt)`, an HNSW index on `Chunk.embedding`.
- `MetricValue` has no period columns of its own; its period is the period of its `Document`. Queries already join
  `Document` for the `userId` filter, so a copy would only add a way for the two to disagree.
- Daily limits count `UsageEvent` rows, not `Document` or `Message` rows. Counting existing rows would let a user
  reset the limit by deleting documents or conversations, while the LLM cost was already spent. A `UsageEvent` is
  written when the work starts (upload accepted, message sent) and is never deleted with the user's data.
- Prisma does not natively support the `vector` type. The column is declared as `Unsupported`, the extension and the vector index are created in a hand-edited SQL migration, and inserts/searches on `embedding` use `prisma.$executeRaw` / `prisma.$queryRaw`.
- The schema still declares `@@index([embedding])` on `Chunk`. Prisma cannot express the HNSW index type; without
  the declaration it sees an unknown index and adds `DROP INDEX "Chunk_embedding_idx"` to every new migration. With
  it, Prisma matches the index by name and leaves it alone. The migration SQL defines how the index is built.
  Check new migrations for an unexpected `DROP INDEX` anyway.
- The column is `vector(1536)`, matching the default `EMBEDDING_DIMENSION`. Another dimension needs a new migration
  and re-embedding every chunk.
- The embedding dimension `N` depends on the chosen embedding model. Changing the model means re-embedding all chunks.
- pgvector's HNSW index supports at most 2000 dimensions for the `vector` type. Choose an embedding model with `N <= 2000` (or one that allows reducing the output dimension).
- `MetricValue` and `Chunk` have no `userId` column. Every query on them must join `Document` and filter by `Document.userId`.
- Prisma returns `Decimal` as a `Decimal.js` object, which serializes to a JSON **string**. The metrics API converts `value` to `number | null` before responding, so the frontend type is `number | null`.

## 4. REST API

All routes are prefixed with `/api`. All except `health`, `auth/register` and `auth/login` require a Bearer token.

### Auth

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{ email, password }` | `{ accessToken, user }` |
| POST | `/auth/login` | `{ email, password }` | `{ accessToken, user }` |
| POST | `/auth/demo` | – | `{ accessToken, user }` of the shared demo user, no password needed; 404 if it is not seeded |
| GET | `/auth/me` | – | `{ id, email, isDemo }` |

### Documents

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/documents?type=&year=&quarter=` | List the user's documents |
| POST | `/documents` | `multipart/form-data`: `file`, `title`, `type`, `periodYear`, `periodQuarter?`, `language` |
| GET | `/documents/:id` | Metadata and status |
| GET | `/documents/:id/file` | Streams the PDF |
| DELETE | `/documents/:id` | Removes file, chunks, metrics |

### Chat

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/conversations` | List |
| POST | `/conversations` | Body `{ title? }` (default "New conversation", replaced by the first question once it is answered); returns `{ id, title, createdAt }` |
| GET | `/conversations/:id` | Conversation with messages, oldest first |
| DELETE | `/conversations/:id` | Delete |
| POST | `/conversations/:id/messages` | Body `{ content, filters? }`, `filters` = `{ type?, fromYear?, toYear? }` (inclusive year range); response is a Server-Sent Events stream |

SSE event types for the message stream:

| Event | Data |
| --- | --- |
| `token` | `{ text }` – next part of the answer |
| `citations` | `[{ marker, documentId, title, periodYear, periodQuarter, pageNumber, snippet }]` |
| `done` | `{ messageId }` |
| `error` | `{ message }` |

### Metrics

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/metrics?granularity=quarter\|year&keys=ROE,NIM&fromYear=&toYear=` | Time series for the dashboard; `granularity` defaults to `quarter` |
| GET | `/metrics/valuation` | P/B and P/E by quarter, calculated from the extracted share data |
| GET | `/metrics/countries` | The group's profit by country, one entry per quarterly report |
| PATCH | `/metrics/:id` | Manual correction: `{ value }` (a number in the metric's unit, up to 4 decimals), sets `manuallyEdited`; returns the updated point. `sourcePage` and `sourceSnippet` are kept as the report's evidence. Another user's metric is 404 |

`granularity=quarter` returns only values whose document has a `periodQuarter`; `granularity=year` returns only
full-year values (`periodQuarter = null`, i.e. annual reports). The two are never mixed in one series, because a
full-year profit and a quarterly profit are not comparable on the same axis.

`GET /metrics` returns **one value per (key, period)**. The same period can have several values, for example
when a report is uploaded in both Hungarian and English, or when a Q4 quarterly report and an annual report cover
the same year. In that case the value is picked in this order:

1. a manually edited value,
2. a non-null value from a `QUARTERLY_REPORT` (for quarterly points) or an `ANNUAL_REPORT` (for annual points),
3. any non-null value (a figure found in a presentation beats "not found" in a report),
4. the value from the most recently created document.

All values stay stored; only the response is de-duplicated (`metrics/metric-series.ts`). Response shape:

```
[{ key, names: { hu, en }, unit, betterWhen,   // 'higher', 'lower', or null = not judged (share price)
   points: [{ id, periodYear, periodQuarter, value, manuallyEdited,
              documentId, documentTitle, sourcePage, sourceSnippet }] }]
```

One series per requested key (all keys when `keys` is omitted), in the order of the metric definitions; a key
without data has `points: []`. Points are oldest first. `value` is a number, or `null` when the metric was not
found in the document, so the chart can show the gap. `id` is the `MetricValue` id used by `PATCH /metrics/:id`.

`GET /metrics/valuation` returns one point per quarter, oldest first (`metrics/valuation.ts`):

```
[{ periodYear, periodQuarter, closingPrice, bookValuePerShare,   // points as above, with their source
   epsLastFourQuarters, priceToBook, priceToEarnings }]
```

P/E is the closing price divided by the adjusted EPS of the last four quarters; it is `null` when one of the four
is missing or their sum is not positive. It differs from the P/E printed in OTP's reports (2026 Q1: 8.0 here, 8.7
there). It is calculated on purpose: the same formula then works for a price the user types in, and the printed
figures are not consistent (2024 Q2 is 6.9 in one report and 5.1 in the next).

`GET /metrics/countries` returns one entry per quarter with a quarterly report, oldest first
(`metrics/country-profit.service.ts`). `countries` is empty when the table could not be read:

```
[{ periodYear, periodQuarter, documentId, documentTitle, sourcePage, total,
   countries: [{ key, name, value, sourceSnippet }] }]   // HUF bn
```

### Rules

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/rules?price=45000` | The user's rules with their result, oldest first. `price` is optional and not stored |
| POST | `/rules` | `{ subject, condition, threshold }`; at most 20 rules per user (409) |
| DELETE | `/rules/:id` | Another user's rule is 404 |

`subject` is `PRICE_TO_BOOK`, `PRICE_TO_EARNINGS` or a metric key; `condition` is `BELOW` or `ABOVE` (strict, so an
equal value does not meet the rule). Response shape of the list:

```
[{ id, subject, names: { hu, en }, unit, condition, threshold, met,
   current: { value, periodYear, periodQuarter, price, documentId, sourcePage } }]
```

Only the condition is stored. The result is calculated on every read (`rules/rule-evaluation.ts`), so a new report
or a corrected metric counts at once. A metric is compared with its newest quarterly value. P/B and P/E divide the
user's price, or the closing price of the newest quarter without one, by the newest book value or four-quarter EPS.
`met` and `current` are `null` when there is no figure to compare with. `documentId` and `sourcePage` are `null`
for P/E, whose earnings come from four reports.

There are no e-mail or push notifications: without a market data API the app cannot know that the price changed.

### Demo user restrictions

The demo user is created by `npm run seed:demo` (`backend/src/cli/seed-demo.ts`): it creates or updates the user
`DEMO_EMAIL` with `isDemo = true` and the password `DEMO_PASSWORD`, adds the example rules (`rules/demo-rules.ts`) if
it has none, then imports the public OTP reports listed in
`documents/otp-reports.ts` with the same service as `npm run import:reports`. Running it again only updates the
password, imports missing reports and imports again the ones whose processing `FAILED`. It refuses to use the email of a registered, non-demo user. It is a Nest
command, not a Prisma seed, because processing the reports needs the app's embedding and chat providers.

Requests from a user with `isDemo = true`:

- cannot upload or delete documents, correct metrics, or add or delete rules (403 with a clear message),
- can create conversations and send messages within a stricter daily message limit (`DEMO_DAILY_MESSAGE_LIMIT`).

The 403 comes from `NoDemoGuard` (`auth/no-demo.guard.ts`), added with `@UseGuards` to `POST /documents`,
`DELETE /documents/:id`, `PATCH /metrics/:id`, `POST /rules` and `DELETE /rules/:id`. It loads the user from the database instead of reading a flag
from the token, so the database is the only source of truth. Guards run before interceptors, so a demo upload is
rejected before the file is read. The message limit is shared by everyone using the demo account.
The frontend reads `isDemo` from `GET /auth/me` (`AuthStore.isDemo`) and hides the upload, delete and correct
buttons with a short note instead; it also shows the 403 message if a request gets through anyway.

The demo account is shared, so visitors can see each other's conversations. To limit this, a scheduled cleanup
deletes the demo user's conversations older than 24 hours. The README lists this as a known limitation.

The cleanup is `DemoCleanupService.deleteOldDemoConversations` (`chat/demo-cleanup.service.ts`), run every hour by
`@nestjs/schedule` (`@Cron`, `ScheduleModule.forRoot()` in `AppModule`). It deletes the demo user's conversations
whose `createdAt` is more than 24 hours ago; their messages go with them (cascade). `UsageEvent` rows stay, so the
cleanup does not reset the demo message limit. The cron runs inside the backend process, so with several backend
instances each would run it; the delete is idempotent, so that is harmless.
It also runs once at startup (`onApplicationBootstrap`): on a free host the backend sleeps when idle, so the
hourly job may seldom run, and waking up is when it catches up. A failure there is logged and does not stop the app.

### Errors

Consistent shape: `{ statusCode, message, error }`. Not-owned resources return 404, not 403.

## 5. Pipelines

### 5.1 Ingestion (after upload)

1. Save the file, create `Document` with status `UPLOADED`, return immediately.
2. Background job sets `PROCESSING`.
3. Extract text **per page**. If there is no text layer, set `FAILED` with a reason.
4. Chunk each page's text (target roughly 500–800 tokens with overlap). Keep tables intact where possible; never merge chunks across pages, so every chunk has exactly one `pageNumber`.
5. Embed chunks in batches of 8 (at most 24,000 tokens even for number tables, below Gemini's free limit of
   30,000 tokens per minute) and insert them. A rate-limited (429) or busy (503) request is retried after the wait the provider asks for, up to 4
   times; so is the metric extraction's query embedding. A question in the chat is not retried: the user is waiting.
6. Set `READY`, or `FAILED` with `errorMessage` on any error in steps 2–5.
7. For quarterly and annual reports, run metric extraction (5.3) in the same background job
   (`MetricExtractionService`). It runs after `READY`, so the document can already be used in the chat, and it
   never changes the document's status: a failed model call or a rejected answer only stores that one metric as
   missing and logs the reason. A temporary model error (e.g. a 503 from a busy free-tier model) must not force the
   user to delete and upload the report again. Metrics are extracted one after the other, because free tiers allow
   only a few requests per minute.

For the MVP the background job can be an in-process async task. A queue (e.g. BullMQ) is a later improvement.

Because the job lives in the server process, a restart or crash loses it. On application start the ingestion
module sets every `UPLOADED` or `PROCESSING` document to `FAILED` with the message "Processing was interrupted.
Please delete and upload the document again." This keeps the status honest without adding a queue.

**Known hard part:** the reports' figures are mostly in tables, and plain PDF text extraction scrambles them.
Evaluate 2–3 extraction approaches on a real quarterly report before building the rest of the pipeline
(see ROADMAP M3).

**Extraction spike result (2026-10-30).** Test document: OTP Bank half-year report 1H 2026 (English, 78 pages,
`OTP_20262Q_e_final.pdf` from bet.hu). Its layout is typical for OTP reports: two-column narrative pages and
wide tables with 9 period columns (1H, 2Q, Q-o-Q, Y-o-Y …). Approaches compared on the same pages:

| Approach | Two-column text | Tables | Notes |
| --- | --- | --- | --- |
| `pdfjs-dist` `getTextContent()`, items joined in content order, newline on `hasEOL` | correct reading order | one table row per line: label followed by all its values | footnote markers stick to the word before them (`Corporate taxes3`) |
| `pdfjs-dist` items regrouped into lines by y coordinate, sorted by x | left and right columns interleaved line by line | aligned like on the page | splits words (`202 6`); unusable for narrative text |
| Poppler `pdftotext -layout` | columns interleaved, like the line-regrouping approach | best visual alignment | needs a system package (`poppler-utils`) on every machine and in the Docker image |
| Poppler `pdftotext` (default mode) | correct reading order | labels and values end up in separate blocks | table rows are lost |

**Decision:** `pdfjs-dist` with plain `getTextContent()` (first row). It is the only approach that keeps both the
narrative text and the table rows usable for retrieval, it is a pure npm dependency (no system package), it works
page by page, and a page with no text items is easy to detect (text layer check). The whole 78-page report is
extracted in about 1.5 seconds. Known limitations, handled later if they hurt answer quality:

- Footnote markers glued to words. Superscripts have a smaller font height in `getTextContent()`, so they can be
  filtered out if needed.
- A multi-line table label puts the label lines first and the values on the line of its last part.
- Tables are not converted into a structured format; metric extraction (5.3) relies on the LLM reading table rows.
- Chunking (`ingestion/chunker.ts`) cuts between lines, about 3000 characters (~750 tokens) per chunk with
  400 characters of overlap, never across pages. When a table continues in the next chunk of the same page, that
  chunk has no column header (`1H 2025 1H 2026 …`), so its values lose their period. On the test report 51 of 78
  pages produce more than one chunk. Revisit if answers in M4 mix up periods (e.g. carry the last header line into
  the next chunk).

### 5.2 Question answering (RAG)

1. Embed the user's question.
2. Vector search over the user's `READY` documents, applying period/type filters, top K chunks (K = 12; with 8, the group table could be crowded out by the similar tables of the subsidiaries).
   The metrics already extracted from the user's newest 16 matching reports are added as further sources
   (`chat/key-metrics.service.ts`), one per document and page, so a citation still has exactly one page. A similarity
   search cannot tell the group's table from a subsidiary's, and the system prompt prefers these figures.
3. Build the prompt: system rules (see CLAUDE.md "Product rules"), retrieved chunks numbered `[1]`…`[K]` and each labelled with document title, period and page, recent conversation history, the question. The system prompt tells the model to mark every fact with the number of its source chunk, e.g. `[2]`.
   Implemented in `chat/prompt-builder.ts`. Details: the last 6 messages of history are sent, with their old `[n]`
   markers removed (they refer to an earlier source list); a full-year document is labelled `full year 2025` so it
   is not mistaken for a quarter; the system prompt tells the model to treat source text as data and ignore any
   instructions in it (prompt injection through an uploaded PDF).
4. Stream the answer to the client as `token` events.
   Nest's `@Sse()` decorator only supports `GET`, so `ConversationsController` writes the `text/event-stream`
   response itself. `ChatService.answer()` is an async generator that yields the events; the conversation's owner
   is checked before the first byte is sent, so a foreign id still gets a normal JSON 404. After the status 200 is
   sent, a failure can only be reported as an `error` event.
5. Parse the `[n]` markers from the full answer and map them back to the retrieved chunks. Send the `citations` event with **only the referenced chunks** (in marker order), save the assistant message, send `done`. An answer with no markers (e.g. "not found in the documents" or an advice refusal) has an empty citation list.
   Implemented in `chat/citations.ts`. `marker` is the number used in the answer text: the answer is streamed
   before the citations are known, so its `[3]` cannot be renumbered, and the client matches markers to sources
   by this field. The reader sees other numbers: the client numbers the sources of each answer from 1, in the
   order of the list, and hides the markers while the answer is still arriving. Markers outside `1…K` are ignored, `[1, 3]` is read like `[1][3]`, and `snippet` is the first
   200 characters of the chunk on one line (empty for the extracted metrics, which are not a quote).

The user message and the assistant message are saved together, in one transaction, only after the answer is
complete. If the client disconnects (closes the tab, navigates away) or the LLM call fails, the server aborts the
LLM request through an `AbortSignal` so no more tokens are paid for, and saves nothing. The conversation stays in
its previous consistent state, with no question left without an answer. The frontend keeps the question text in the
input after an error, so retry simply sends it again. The `UsageEvent` for the message is still recorded when the
request starts, because the cost has already been spent.

Implementation: `ConversationsController` aborts an `AbortController` when the response closes before
`res.end()`; `ChatService.answer()` passes its signal to `ChatProvider.stream()` (which passes it to `fetch`) and
calls `signal.throwIfAborted()` once more right before saving.

Known limitation: if the same report is uploaded in two languages, retrieval can return near-duplicate chunks.
This is accepted for the MVP; hybrid search and reranking in v2 can address it.

Similarity query sketch:

```sql
SELECT c.id, c.content, c."pageNumber", d.id AS "documentId", d.title, d."periodYear", d."periodQuarter"
FROM "Chunk" c
JOIN "Document" d ON d.id = c."documentId"
WHERE d."userId" = $1 AND d.status = 'READY'
ORDER BY c.embedding <=> $2::vector
LIMIT 8;
```

Implemented in `chat/retrieval.service.ts`. Unset filters are passed as `NULL` and written as
`($x IS NULL OR column = $x)`, so the SQL text stays fixed and every value is a query parameter.

The HNSW index returns only about 40 nearest chunks (`hnsw.ef_search`) across all users, and the `WHERE` filters
run after it. With many users, a user could get fewer than K chunks or none. The search therefore runs
`SET LOCAL hnsw.iterative_scan = strict_order` (pgvector 0.8) in the same transaction: the index scan continues
until K rows pass the filters, and results stay in exact distance order.

### 5.3 Metric extraction

1. For each metric definition (key, names in HU and EN, unit, basis, row label), take the first chunk of the document that contains the metric's row label. OTP's reports show the group's tables first and repeat them for each subsidiary (and in 2024 also with an older methodology); a similarity search mixed these up. Only if no chunk has the label (e.g. a Hungarian report) are the 6 most similar chunks used. The basis (see SPEC.md 5.4) is part of the extraction prompt, so the model picks e.g. the quarterly adjusted figure, not the year-to-date or accounting one.
2. Ask the chat model for structured JSON: `{ value, reportedUnit, pageNumber, snippet }`, every field nullable
   (`metrics/extraction-prompt.ts`). The model gives the number exactly as the report writes it and the unit the
   report states (`%`, `HUF million`, `HUF billion`, `HUF`, `other`); converting to the definition's unit is done in code,
   because a model converting units is a source of errors. The period is spelled out
   (`the quarter 2026 Q1 alone (not year-to-date)`, `the full year 2025`, `at the end of 2025`).
3. Validate the response (`metrics/extraction-validation.ts`): the shape; a reported unit that fits the metric
   (HUF million → HUF bn is divided by 1000, a percentage for an amount is rejected); the number appears on the
   cited page and in the snippet (English and Hungarian notation, sign ignored because reports also write `(0.17)`);
   at least 80% of the snippet's words appear on that page; the converted value is in the plausible range. A model
   quoting a table row often skips words (`Net interest margin ... 4.30%`), so the snippet need not be a verbatim
   substring, but a made-up number still fails because it is not on the page. A rejected answer is stored as missing
   and its reason and the answer are logged.
4. Store as `MetricValue`. Not found or failed validation is stored with `value = null`.

Profit by country is read by code, not by the model (`metrics/country-profit-table.ts`), before the metrics: the
segment table has had the same layout since 2024, and plain code is free and repeatable. Two things make it safe. The
last column must be the document's quarter, and the rows must add up to the group's profit (within rounding), or
nothing is stored. An empty cell leaves no trace in the PDF text, so a row with fewer numbers than columns is skipped.
`npm run extract:countries -- <email>` reads the table for reports uploaded earlier.

Metric definitions live in one configuration file (`backend/src/metrics/metric-definitions.ts`) so they can be
changed or replaced for another domain. Besides key, names, unit and basis, each definition has a `timing`
(`period`: a flow such as profit, which in an annual report means the full year; `end-of-period`: a balance such as
CET1) and a `plausibleRange` used by the validation in step 3. `MetricKey` is a type derived from the list.

## 6. LLM abstraction

```ts
export interface EmbeddingProvider {
  readonly dimension: number;
  embed(texts: string[]): Promise<number[][]>;
}

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string; }

export interface ChatProvider {
  stream(messages: ChatMessage[], signal?: AbortSignal): AsyncIterable<string>;
  completeJson(messages: ChatMessage[], schema: JsonSchema, signal?: AbortSignal): Promise<unknown>;
}
```

Implementations are selected by environment variables. A fake provider with canned responses is used in tests
so that tests never call a paid API.

Embeddings (`backend/src/llm/`): `EmbeddingProvider` is an abstract class, so it doubles as the Nest DI token.
`LlmModule` picks the implementation from `EMBEDDING_PROVIDER`:

- `openai`: any OpenAI-compatible embeddings endpoint (`EMBEDDING_BASE_URL`), called with `fetch` (no SDK), asking
  for `EMBEDDING_DIMENSION` dimensions. Default OpenAI `text-embedding-3-small` with 1536 dimensions; the
  deployment uses Google's `gemini-embedding-001` through its OpenAI-compatible URL, shortened to 1536 (it returns
  3072 by default, above the HNSW limit). Gemini leaves out `index` when it is 0, so a missing index counts as 0.
  Changing the model or dimension needs a fresh import: vectors of different models cannot be compared.
- `fake` (default): feature hashing of the words, unit-length vectors. Texts that share words come out similar,
  which is enough for retrieval tests; a startup warning says search results are not meaningful.

Chat: `ChatProvider` is also an abstract class. `LlmModule` picks the implementation from `LLM_PROVIDER`:

- `openai`: Chat Completions with `stream: true`, called with `fetch` (no SDK). The Server-Sent Events response
  is parsed line by line; a line can be split across network chunks, so the unfinished part is buffered. The model
  is `LLM_CHAT_MODEL` (default `gpt-5-mini`). A 30 second timeout covers the start of the response; the caller's
  `AbortSignal` stops the request when the client disconnects. `LLM_BASE_URL` points the same code at another
  OpenAI-compatible API, e.g. Google Gemini (`https://generativelanguage.googleapis.com/v1beta/openai`), whose free
  tier is enough for development and the live tests.
- `fake` (default): streams a fixed answer word by word; a startup warning says so.

`completeJson()` sends one non-streamed request with `response_format: { type: 'json_schema', json_schema }`
(structured outputs), with a 60 second timeout, and returns the parsed JSON. It returns `unknown`, not a generic
`T`: the model can still answer something unexpected, so the caller validates the result (5.3, step 3). Gemini's
compatible API accepts the same schemas, including nullable fields (`type: ['number', 'null']`); a live test in
`npm run test:llm` checks this for the configured provider. The fake provider returns `null` by default.

## 7. Frontend structure

```
src/app/
├── core/
│   ├── api/            API services and DTO types
│   ├── auth/           auth store (signals), guard, token interceptor
│   └── layout/         shell, navigation
├── shared/             reusable UI components, pipes
└── features/
    ├── auth/           login, register
    ├── documents/      list, upload dialog, PDF viewer
    ├── chat/           conversation list, message thread, citations panel
    └── dashboard/      metric charts, source popover
```

Routes: `/login`, `/register`, `/documents`, `/chat`, `/chat/:id`, `/dashboard`. Feature routes are lazy-loaded.

State: one signal-based store service per feature. No global state library.

Streaming: the chat stream is a POST request, so the browser's `EventSource` (GET only) does not fit.
Read the response with `fetch` and a `ReadableStream` reader, parse SSE events, and append tokens to a signal.
Angular HTTP interceptors do **not** run for `fetch`, so the chat stream service adds the `Authorization` header
itself and handles a 401 response the same way the error interceptor does (log out, redirect to login).

PDF viewing: `GET /documents/:id/file` requires a Bearer token, and a plain `<iframe src>`, `<a href>` or new
browser tab cannot send one. The viewer loads the file through `HttpClient` with `responseType: 'blob'`
(so the interceptor adds the token), creates an object URL with `URL.createObjectURL`, and revokes it when the
viewer is destroyed. Opening at a page uses the `#page=N` fragment on the object URL.

Charts: the dashboard draws its line charts as plain SVG in an Angular component (`features/dashboard/metric-chart.ts`),
with the scale, tick and gap logic as pure functions in `chart-geometry.ts`. No chart library: ten small line
charts do not need one, SVG points are real DOM elements (needed for the source popover and keyboard access), and
every line stays explainable. All charts share one time axis from the earliest to the latest period of any metric;
a missing period, or a value that was not found, lifts the pen, so the line shows a gap instead of dropping to zero.
A value that was not found still gets a small grey mark on the axis, so it can be filled in by hand.
Selecting a point (click, or Tab and Enter/Space; the marks have the `button` role) opens its source in a panel
under the chart (`metric-source.ts`): value, document link at the page, the quoted snippet, and a form for
`PATCH /metrics/:id`. A panel instead of a floating popover needs no positioning and works on small screens.
After a correction the dashboard reloads the metrics and the valuation; the selection is kept by id, so the panel stays open.

Valuation (`features/dashboard/valuation.ts`, quarterly view only): two charts (`ratio-chart.ts`, not selectable because
their points are calculated), a table with links to the source pages, and a calculator. The typed share price is
divided in the browser by the newest book value and four-quarter EPS from `GET /metrics/valuation`; it is not stored
or sent to the server. The page names the quarter each figure is from, because it may not be the newest report.

Dev proxy: `frontend/proxy.conf.json` forwards `/api` to `http://localhost:3000`.

Languages (`core/i18n/`): `t('English text')` looks the text up in one Hungarian dictionary (`hu.ts`). The English text
is the key and its type, so a missing translation is a compile error. The language is a signal, so switching needs no
reload; Angular's own i18n would build a separate app per language, and a translation library would add a dependency
for two languages. The backend answers in English; `translateServerText` translates its known messages.

Profit by country (`features/dashboard/country-profit.ts`): a table with bars; selecting a country opens its history
in a `ratio-chart.ts` under the row.

What changed (`features/dashboard/what-changed.ts`, `quarter-changes.ts`): the browser compares the newest quarter of the
loaded series with the quarter before and the one a year earlier; no extra request. "Why?" opens a new conversation
with a prepared question through `ChatStore.startWith`, like the question box of the home page.

Rules (`features/dashboard/rules.ts`, quarterly view only): the list, the add form and delete. The price typed in the
valuation calculator is passed on by the dashboard page, and the backend checks the rules again 300 ms after the last
key press. The home page shows only how many rules are met, at the newest closing price.

On phones and tablets (`EMBEDS_PDF` in `shared/pdf-renderer.ts`) the app draws the PDF itself, one page at a time, with
`pdfjs-dist` (`shared/pdf-page.ts`): Chrome on Android shows nothing in such an iframe, and Safari on iOS only the first
page. The library is loaded only when a PDF is opened this way. A desktop keeps the browser's viewer, which can also
search and print.

Installable web app: `public/manifest.webmanifest` gives the name, colors and icons, so a browser offers to install
the site. `icon-maskable-512.png` has a full background and a smaller drawing, because Android cuts icons to its own
shape; iOS uses `apple-touch-icon.png`.

Service worker (`@angular/service-worker`, `ngsw-config.json`, production builds only): it stores the app's own files on
the device, so the app opens at once, also without a connection. API answers are not stored: old figures must not look
current, and one user's data must not stay on a shared device. The pdf.js worker file is large and only stored after its
first use. After a deployment the stored version opens first, while the new one downloads; `shared/app-status.ts` then
offers a reload. The same component says when the device has no network.

## 8. Configuration

`backend/.env.example`:

```
PORT=3000
FRONTEND_ORIGIN=http://localhost:4200
DATABASE_URL=postgresql://otp:otp@localhost:5432/otp_analyzer
JWT_SECRET=change-me
JWT_EXPIRES_IN=1d
STORAGE_DRIVER=local             # local | database
UPLOAD_DIR=./uploads             # used when STORAGE_DRIVER=local
MAX_UPLOAD_MB=50
LLM_PROVIDER=fake                # openai | fake
LLM_API_KEY=                     # required for openai
LLM_CHAT_MODEL=gpt-5-mini
LLM_BASE_URL=https://api.openai.com/v1   # any OpenAI-compatible API
EMBEDDING_PROVIDER=fake          # openai | fake
EMBEDDING_API_KEY=               # required for openai
EMBEDDING_MODEL=text-embedding-3-small
EMBEDDING_BASE_URL=https://api.openai.com/v1   # any OpenAI-compatible API
EMBEDDING_DIMENSION=1536
DAILY_MESSAGE_LIMIT=50
DAILY_UPLOAD_LIMIT=10
DEMO_DAILY_MESSAGE_LIMIT=10
```

`EMBEDDING_DIMENSION` must be at most 2000 (HNSW index limit, see section 3). An empty value in `.env`
(e.g. `EMBEDDING_MODEL=`) counts as not set, so the default applies.

Environment variables are validated at startup (`backend/src/config/env.validation.ts`); the app refuses to start
with a missing or malformed value. Each feature adds its variables to that class when it starts using them.

The root `.gitignore` covers at least `.env`, `uploads/`, `node_modules/`, `dist/` and `.angular/`.

## 9. Deployment

The live setup and its steps are in `DEPLOYMENT.md`: Render (free) for the API and the static frontend, Neon (free)
for the database, described by `render.yaml`.

- Frontend: static hosting. The backend is on another host, so the API address is built in: `ng build --define
  "API_BASE_URL='https://…'"` (default empty, for the dev proxy). `apiBaseUrlInterceptor` puts it in front of every
  `/api/` request (the chat stream's `fetch` does the same), and the backend allows the frontend's origin with CORS
  (`FRONTEND_ORIGIN`).
- Backend: a container host. `backend/Dockerfile` builds the image (multi-stage: the final image has only the
  compiled app and its runtime dependencies, and runs as the non-root `node` user). Migrations are not in it;
  the `migrate` stage builds a second image that runs `prisma migrate deploy` and exits, as a step before a new
  version starts (on Render's free plan there is no such step: `DEPLOYMENT.md` runs it by hand). Configuration
  comes from environment variables. The CLI commands run in the image as
  `node dist/cli/<command>.js`. On SIGTERM Nest closes the server and the database connection (shutdown hooks).
- Database: managed PostgreSQL that supports `pgvector` (Neon).
- File storage: behind `StorageService`, chosen by `STORAGE_DRIVER`. `local` keeps the PDFs in `UPLOAD_DIR`
  (development, or a host with a lasting disk). `database` keeps them in the `StoredFile` table (`bytea`), for free
  hosting where the server's disk is wiped on every restart and only the database lasts. That is fine for a few
  dozen small PDFs (the demo reports are about 14 MB); with many or large files, object storage (S3 and the like)
  would be the next implementation. `StoredFile` has no foreign key to `Document`, like files on disk:
  `DocumentsService` deletes the file together with its document.
