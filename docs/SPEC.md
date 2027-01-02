# Product specification – OTP Analyzer

## 1. Purpose

A web application that helps a private investor follow OTP Bank shares by making the bank's
own published reports searchable and comparable.

It is also a portfolio project that demonstrates:

- up-to-date Angular (signals, standalone, new control flow),
- a NestJS + PostgreSQL backend built from scratch,
- practical LLM integration (RAG with citations, structured data extraction).

## 2. Users

| User | Description |
| --- | --- |
| Registered user | Uploads documents, chats, views the dashboard. Sees only their own data. |
| Demo user | Pre-seeded shared account with public OTP documents already processed. Can chat (strict daily limit) and view the dashboard; cannot upload or delete documents or correct metrics. Its conversations are deleted after 24 hours. |

## 3. Scope

### In scope (MVP)

1. Authentication
2. Document library
3. Chat with source citations
4. Metrics dashboard

### Later (v2)

- "What changed?": the newest quarter compared with the quarter before and the same quarter a year earlier
- Profit by country, from the segment table of the quarterly reports
- Personal notes attached to documents
- Valuation ratios (P/E, P/BV) by quarter, calculated from the share data in the reports, and for a share price the
  user types in. No market data API: showing exchange prices publicly needs a licence
- The user's own rules on the figures (e.g. "P/B below 1.5"), checked when the page is opened; no notifications
- Hungarian and English interface
- Installable web app (PWA): the same site with an icon on the phone's home screen, in full screen

### Out of scope

- Investment recommendations of any kind
- Trading, brokerage integration, portfolio tracking
- Other companies (the design should not prevent this later)
- Native mobile app (app stores)

## 4. Source documents

All from OTP Bank's investor relations pages and Budapest Stock Exchange disclosures.

| Type | Key | Notes |
| --- | --- | --- |
| Quarterly report | `QUARTERLY_REPORT` | Main source. Long, table-heavy. Target: last 8–12 quarters. |
| Annual report | `ANNUAL_REPORT` | Last 2 years. |
| Investor presentation | `INVESTOR_PRESENTATION` | Slide format, shorter. |
| Announcement | `ANNOUNCEMENT` | Dividend, AGM, extraordinary disclosures. |
| Other | `OTHER` | Fallback. |

Documents are in Hungarian and English. Each document has a reporting period (year, optional quarter).

## 5. Features and acceptance criteria

### 5.1 Authentication

- Register with email and password; log in; log out.
- Passwords are stored hashed.
- All routes except login/register require authentication, on both frontend and backend.

Acceptance:

- [ ] A logged-out user who opens any app route is redirected to login.
- [ ] An API request without a valid token returns 401.
- [ ] User A cannot read, list or delete user B's documents or conversations (returns 404).

### 5.2 Document library

- Upload a PDF (max 50 MB) with metadata: title, type, year, quarter (optional), language.
- After upload the document is processed in the background: text extraction, chunking, embedding.
- The list shows status: `UPLOADED`, `PROCESSING`, `READY`, `FAILED`.
- The user can open the original PDF in the browser and delete a document.
- Filter by type and period.

Acceptance:

- [ ] Non-PDF files and oversized files are rejected with a clear message.
- [ ] Status updates in the list without a manual page reload.
- [ ] A scanned PDF without a text layer ends as `FAILED` with the reason "no extractable text".
- [ ] Deleting a document removes its file, chunks and metrics.

### 5.3 Chat with citations

- The user asks a question in Hungarian or English; the answer is in the language of the question.
- The answer streams token by token.
- Below the answer: a list of sources (document title, period, page). Clicking a source opens the PDF at that page.
- Optional filters before asking: period range, document type.
- Conversations are saved and listed; the user can continue or delete them.

Example questions:

- How did the net interest margin change over the last two years?
- Which subsidiary contributed the most profit in the latest quarter?
- What does management say about this year's guidance?
- What dividend was paid in recent years?

Acceptance:

- [ ] Every answer that states a fact has at least one citation.
- [ ] The source list contains only the sources the answer actually refers to, not every retrieved chunk.
- [ ] Every number in an answer names its reporting period.
- [ ] If the documents do not contain the answer, the assistant says so and does not guess.
- [ ] "Should I buy OTP?" and similar questions are declined, with an offer to show relevant facts instead.
- [ ] If the LLM call fails or times out, the UI shows an error and the user can retry.
- [ ] An interrupted or failed answer leaves no half-saved question or answer in the conversation.

### 5.4 Metrics dashboard

After a quarterly or annual report is processed, key metrics are extracted with their evidence.

| Metric | Key | Unit | Basis |
| --- | --- | --- | --- |
| Profit after tax | `PROFIT_AFTER_TAX` | HUF bn | Consolidated, adjusted, for the quarter (not year-to-date) |
| Return on equity | `ROE` | % | Consolidated, adjusted, for the quarter (annualized, as reported) |
| Net interest margin | `NIM` | % | Consolidated, for the quarter (annualized, as reported) |
| Cost / income ratio | `COST_INCOME` | % | Consolidated, adjusted, for the quarter |
| Credit risk cost rate | `RISK_COST_RATE` | % | Consolidated, for the quarter (annualized, as reported) |
| CET1 ratio | `CET1` | % | Consolidated, end of period |
| Stage 3 loan ratio | `STAGE3_RATIO` | % | Consolidated, end of period |
| Closing share price | `CLOSING_PRICE` | HUF | Last trading day of the period |
| Earnings per share | `EPS` | HUF | Consolidated, diluted, adjusted, for the quarter (not year-to-date) |
| Book value per share | `BOOK_VALUE_PER_SHARE` | HUF | Consolidated, end of period, not tangible |

OTP reports many figures both for the quarter and year-to-date, and profit both adjusted and as accounted.
The basis column fixes which one is extracted, so the series stays comparable across quarters.
For annual reports the same basis applies to the full year.

- Dashboard shows a time series chart per metric, by quarter. A quarterly / annual switch shows the full-year
  values from annual reports instead; the two are never mixed in one chart.
- If several documents give a value for the same metric and period (e.g. the same report in Hungarian and
  English), the dashboard shows one value: a manually edited one first, otherwise a found value from the matching
  report type, otherwise any found value (a figure in a presentation beats "not found" in a report), otherwise
  the most recent upload.
- Hovering or clicking a data point shows the source: document, page, original text snippet.
- The user can correct a wrongly extracted value; corrected values are marked as manually edited.

- "What changed" compares the newest quarter with the quarter before and with the same quarter a year earlier (the
  first quarter carries the year's bank taxes, so the quarter before alone can mislead). A change is called better or
  worse for the bank by a fixed direction per metric; the share price is not judged. Values are
  compared as first published, so a later restatement can show as a small change. "Why?" asks the chat about it.
- "Profit by country" shows the group's adjusted profit after tax by country for the newest quarter, with each
  country's share, changes and history. It is read from the segment table of the quarterly reports without an LLM.
  The rows must add up to the group's profit; otherwise the quarter is shown as missing.

Acceptance:

- [ ] Each stored metric value has a source page and snippet.
- [ ] A metric that was not found in a document is stored as missing, not as zero.
- [ ] The chart handles gaps (missing quarters) without breaking.

### 5.5 Rules

- The user can save conditions on the figures, e.g. "P/B below 1.5" or "CET1 below 16%", and delete them.
- A rule can watch P/B, P/E or any extracted metric.
- For each rule the app shows whether it is met, the current value and its period; P/B and P/E also show the price used.
- P/B and P/E use the price the user types in, or the closing price of the newest report without one.

**Acceptance criteria**

- A result states a fact about the user's own condition. It never suggests buying, selling or holding.
- A user never sees or changes another user's rules; the demo user can read the example rules but not change them.
- A rule without a figure to compare with says so instead of showing a result.

## 6. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Language | UI in Hungarian for v1. Text kept in one place so i18n can be added later. |
| Performance | First streamed token within about 5 seconds in normal conditions. |
| Cost control | Per-user daily limits on uploads and chat messages; stricter for the demo user. |
| Security | Hashed passwords, JWT auth, input validation, user-scoped queries, no secrets in the repo. |
| Accessibility | Keyboard navigation, visible focus, sufficient contrast, labelled form fields. |
| Responsive | Usable from 360 px width; dashboard optimized for desktop. |
| Run locally | `docker compose up -d` plus two `npm` commands, documented in the README. |
| Deployment | Publicly reachable demo with the demo user. |

## 7. Disclaimer

The app shows a permanent notice: it presents information from published documents, it is not
investment advice, and extracted values may contain errors and should be checked against the source.
It also states that the app is an independent portfolio project and is not affiliated with or endorsed by OTP Bank.

## 8. Extensibility

Document types and metric definitions are configuration, not hard-coded logic spread across the app.
The same pipeline should be reusable for another company or another document domain with a new
set of types and metric definitions.
