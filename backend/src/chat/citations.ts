import { KEY_METRICS_HEADING } from './key-metrics.service.js';
import type { RetrievedChunk } from './retrieval.service.js';

// What the client shows under an answer, and what is saved in Message.citations.
export interface Citation {
  // The number used in the answer text, e.g. 3 for "[3]", so the client can link marker and source.
  marker: number;
  documentId: string;
  title: string;
  periodYear: number;
  periodQuarter: number | null;
  pageNumber: number;
  // Text of the document. Empty for the extracted metrics: their source text is ours, not a quote.
  snippet: string;
}

// Long enough to recognize the passage, short enough for a list under the answer.
export const SNIPPET_LENGTH = 200;

// "[2]", and also "[1, 3]", which models sometimes write instead of "[1][3]".
const MARKER = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

// Maps the [n] markers of a finished answer back to the chunks that were numbered [1]…[K] in the prompt
// (ARCHITECTURE.md 5.2, step 5). Only referenced chunks are returned, in the order they are first cited.
// Numbers outside 1…K are ignored: the model made them up, so there is no source to show.
export function extractCitations(
  answer: string,
  chunks: RetrievedChunk[],
): Citation[] {
  const markers = new Set<number>();
  for (const match of answer.matchAll(MARKER)) {
    for (const number of match[1].split(',')) {
      const marker = Number(number.trim());
      if (marker >= 1 && marker <= chunks.length) {
        markers.add(marker);
      }
    }
  }

  return [...markers].map((marker) => {
    const chunk = chunks[marker - 1];
    return {
      marker,
      documentId: chunk.documentId,
      title: chunk.title,
      periodYear: chunk.periodYear,
      periodQuarter: chunk.periodQuarter,
      pageNumber: chunk.pageNumber,
      snippet: chunk.content.startsWith(KEY_METRICS_HEADING)
        ? ''
        : toSnippet(chunk.content),
    };
  });
}

function toSnippet(content: string): string {
  const text = content.replace(/\s+/g, ' ').trim();
  return text.length <= SNIPPET_LENGTH
    ? text
    : `${text.slice(0, SNIPPET_LENGTH).trimEnd()}…`;
}
