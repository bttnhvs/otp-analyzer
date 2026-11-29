import type { ExtractionSource } from './extraction-prompt.js';
import type { MetricDefinition } from './metric-definitions.js';

// What is stored for one metric (the MetricValue fields that come from extraction).
export interface ExtractedMetric {
  value: number | null;
  sourcePage: number | null;
  sourceSnippet: string | null;
}

export type ValidationResult =
  | { ok: true; metric: ExtractedMetric }
  // A rejected answer is stored as missing; the reason only goes to the log.
  | { ok: false; reason: string };

export const NOT_FOUND: ExtractedMetric = {
  value: null,
  sourcePage: null,
  sourceSnippet: null,
};

// Checks the model's answer before it is stored (ARCHITECTURE.md 5.3, step 3):
// the shape, a plausible value, and that the quoted snippet really is on the cited page.
// The last check catches a value the model made up: it cannot quote text that is not there.
export function validateExtraction(
  answer: unknown,
  definition: Pick<MetricDefinition, 'plausibleRange'>,
  sources: ExtractionSource[],
): ValidationResult {
  if (answer === null) {
    return { ok: true, metric: NOT_FOUND };
  }
  if (!isRecord(answer)) {
    return { ok: false, reason: 'the answer is not an object' };
  }
  const { value, pageNumber, snippet } = answer;
  if (value === null) {
    return { ok: true, metric: NOT_FOUND };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { ok: false, reason: 'value is not a number' };
  }
  const { min, max } = definition.plausibleRange;
  if (value < min || value > max) {
    return {
      ok: false,
      reason: `value ${value} is outside the plausible range ${min}…${max}`,
    };
  }
  if (typeof pageNumber !== 'number' || typeof snippet !== 'string') {
    return { ok: false, reason: 'a value without page number or snippet' };
  }
  const pageText = sources
    .filter((source) => source.pageNumber === pageNumber)
    .map((source) => source.content)
    .join('\n');
  if (pageText === '') {
    return { ok: false, reason: `page ${pageNumber} was not in the excerpts` };
  }
  if (
    snippet.trim() === '' ||
    !normalize(pageText).includes(normalize(snippet))
  ) {
    return { ok: false, reason: `the snippet is not on page ${pageNumber}` };
  }
  return {
    ok: true,
    metric: { value, sourcePage: pageNumber, sourceSnippet: snippet.trim() },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// PDF text has line breaks and repeated spaces where the model writes one space.
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}
