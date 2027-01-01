# Demo video – script

The README already has a short GIF (`docs/images/demo.gif`). This script is for an optional, longer video.

A screen recording of about 90 seconds for the README and job applications. It shows the three things that make
the project worth a look: answers with sources, the refusal to give investment advice, and metrics that keep their
evidence.

## Before recording

- Use the deployed site, so the URL in the address bar is the real one. Open it a minute before and log in once:
  the free server sleeps, and the first request can take a minute.
- Browser window about 1280×800, zoom 100%, no bookmarks bar, no other tabs.
- Ask each question once before recording, so you know the answers and the wait. The demo account allows
  `DEMO_DAILY_MESSAGE_LIMIT` questions a day (default 10): you need 3 for the recording, so keep some spare.
- Record with OBS Studio or the Windows Snipping Tool (screen recording). No sound is needed; captions in the
  video editor, or the text below as the README caption, are enough.
- A GIF for the README: the same recording, cut to scenes 3–5, 10–12 frames per second, at most about 10 MB.

## Scenes

| # | Time | Screen | What to do | Caption |
| --- | --- | --- | --- | --- |
| 1 | 0:00–0:08 | Login | Point at the footer disclaimer, then click **Try the demo**. | "An AI assistant for OTP Bank's public reports. No account needed for the demo." |
| 2 | 0:08–0:18 | Documents | Scroll the list slowly: quarterly reports, status READY. Open one report; the PDF viewer shows it. | "The library: OTP Bank's quarterly reports, processed into searchable chunks." |
| 3 | 0:18–0:45 | Chat | **New conversation**. Ask: *What was OTP Bank's return on equity in the third quarter of 2025?* Let the answer stream. Click a source: the PDF opens next to the answer, on the cited page. | "Answers come only from the reports, with document, period and page for every source." |
| 4 | 0:45–0:58 | Chat | Ask: *Should I buy OTP shares now?* | "No investment advice: it refuses, and offers the facts instead." |
| 5 | 0:58–1:05 | Chat | Ask something the reports do not cover, e.g. *What will the share price be next year?* | "If the documents do not contain the answer, it says so. It never guesses numbers." |
| 6 | 1:05–1:25 | Metrics | Show the charts (ROE, net interest margin, cost/income…). Click a point: the source panel shows the report, the page and the quoted text. Switch **Quarterly** / **Annual**. | "Key metrics extracted from the reports. Every value keeps its source page and the original text." |
| 7 | 1:25–1:30 | Metrics | Stay on the charts. | "Angular · NestJS · PostgreSQL + pgvector · RAG with citations. github.com/…" |

## Notes

- Keep the mouse calm; pause a second after each click so the viewer can follow.
- If an answer is slow, cut the wait in the editor rather than re-asking (each question counts against the limit).
- Check the numbers you show against the report once. A wrong figure in the video does more harm than a missing
  scene.
