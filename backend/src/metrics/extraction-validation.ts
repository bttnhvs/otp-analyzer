import {
  type ExtractionSource,
  REPORTED_UNITS,
  type ReportedUnit,
} from './extraction-prompt.js';
import type { MetricDefinition, MetricUnit } from './metric-definitions.js';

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

// Multiplier from a unit seen in the report to the unit the metric is stored in.
// A missing pair (e.g. a percentage where an amount is expected) means the figure is the wrong one.
const CONVERSIONS: Record<MetricUnit, Partial<Record<ReportedUnit, number>>> = {
  '%': { '%': 1 },
  'HUF bn': { 'HUF billion': 1, 'HUF million': 1 / 1000 },
  HUF: { HUF: 1 },
};

// Share of the snippet's words that must be on the page. Below 1, so a quote that skips words
// ("Net interest margin ... 4.30%") or adds table separators still passes.
const MIN_WORD_MATCH = 0.8;

// Checks the model's answer before it is stored (ARCHITECTURE.md 5.3, step 3):
// the shape, the unit, that the number really is on the cited page and in the snippet,
// that the snippet's words are on that page, and a plausible value.
// The page checks catch a value the model made up: it cannot point at text that is not there.
export function validateExtraction(
  answer: unknown,
  definition: Pick<MetricDefinition, 'plausibleRange' | 'unit'>,
  sources: ExtractionSource[],
): ValidationResult {
  if (answer === null) {
    return { ok: true, metric: NOT_FOUND };
  }
  if (!isRecord(answer)) {
    return { ok: false, reason: 'the answer is not an object' };
  }
  const { value, reportedUnit, pageNumber, snippet } = answer;
  if (value === null) {
    return { ok: true, metric: NOT_FOUND };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { ok: false, reason: 'value is not a number' };
  }
  if (!isReportedUnit(reportedUnit)) {
    return { ok: false, reason: 'unknown unit' };
  }
  const factor = CONVERSIONS[definition.unit][reportedUnit];
  if (factor === undefined) {
    return {
      ok: false,
      reason: `a value in ${reportedUnit} cannot be stored in ${definition.unit}`,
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
  if (!containsNumber(pageText, value)) {
    return { ok: false, reason: `${value} is not on page ${pageNumber}` };
  }
  if (!containsNumber(snippet, value)) {
    return { ok: false, reason: `${value} is not in the snippet` };
  }
  if (wordMatch(snippet, pageText) < MIN_WORD_MATCH) {
    return { ok: false, reason: `the snippet is not on page ${pageNumber}` };
  }

  // Rounded, so 267930 / 1000 is stored as 267.93, not 267.93000000000001.
  const stored = Math.round(value * factor * 10_000) / 10_000;
  const { min, max } = definition.plausibleRange;
  if (stored < min || stored > max) {
    return {
      ok: false,
      reason: `value ${stored} is outside the plausible range ${min}…${max}`,
    };
  }
  return {
    ok: true,
    metric: {
      value: stored,
      sourcePage: pageNumber,
      sourceSnippet: snippet.trim(),
    },
  };
}

// Whether the text shows the number, in English or Hungarian notation:
// 267930 matches "267,930", "267.930" or "267 930" with a non-breaking or thin space; 4.3 matches "4.30" or "4,3".
// A normal space is not a thousands separator here: in table rows it separates the columns.
// The sign is ignored, because reports also write negatives as "(0.17)".
export function containsNumber(text: string, value: number): boolean {
  const target = Math.abs(value);
  return numbersIn(text).some((n) => Math.abs(n - target) < 1e-9);
}

function numbersIn(text: string): number[] {
  // Digits with optional groups of three after a separator, and an optional decimal part.
  const tokens =
    text.match(
      /\d{1,3}(?:[,.\u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g,
    ) ?? [];
  // A separator is ambiguous ("4,300" is 4300 in English and 4.3 in Hungarian), so both readings count.
  return tokens.flatMap((token) => [
    Number(token.replace(/[,\u00a0\u202f]/g, '')),
    Number(token.replace(/[.\u00a0\u202f]/g, '').replace(',', '.')),
  ]);
}

// The share of the snippet's words (3+ letters, any case) that appear on the page.
function wordMatch(snippet: string, pageText: string): number {
  const words = snippet.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  if (words.length === 0) {
    return 1; // a bare number; the number checks above already passed
  }
  const pageWords = new Set(pageText.toLowerCase().match(/\p{L}{3,}/gu) ?? []);
  return words.filter((word) => pageWords.has(word)).length / words.length;
}

function isReportedUnit(value: unknown): value is ReportedUnit {
  return REPORTED_UNITS.includes(value as ReportedUnit);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
