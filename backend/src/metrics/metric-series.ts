import type { DocumentType } from '../generated/prisma/enums.js';
import {
  METRIC_DEFINITIONS,
  type MetricDefinition,
  type MetricKey,
  type MetricUnit,
} from './metric-definitions.js';

// 'quarter': values from documents with a periodQuarter. 'year': full-year values (periodQuarter = null).
// Never mixed in one series: a full-year profit and a quarterly profit do not belong on the same axis.
export const GRANULARITIES = ['quarter', 'year'] as const;
export type Granularity = (typeof GRANULARITIES)[number];

// One stored MetricValue with the document fields needed to pick and show it.
export interface StoredMetric {
  id: string;
  key: string;
  value: number | null;
  sourcePage: number | null;
  sourceSnippet: string | null;
  manuallyEdited: boolean;
  document: {
    id: string;
    title: string;
    type: DocumentType;
    periodYear: number;
    periodQuarter: number | null;
    createdAt: Date;
  };
}

// One point of a dashboard chart, with the evidence for the source popover.
export interface MetricPoint {
  id: string; // the MetricValue id, used by PATCH /metrics/:id
  periodYear: number;
  periodQuarter: number | null;
  value: number | null; // null = not found in the report; the chart shows a gap
  manuallyEdited: boolean;
  documentId: string;
  documentTitle: string;
  sourcePage: number | null;
  sourceSnippet: string | null;
}

export interface MetricSeries {
  key: MetricKey;
  names: { hu: string; en: string };
  unit: MetricUnit;
  betterWhen: MetricDefinition['betterWhen'];
  points: MetricPoint[]; // oldest period first
}

// Builds one series per requested key (in the order of METRIC_DEFINITIONS), with one point per period.
// A key without any stored value still gets a series with no points, so the dashboard can say "no data".
export function buildSeries(
  rows: StoredMetric[],
  keys: readonly MetricKey[],
  granularity: Granularity,
): MetricSeries[] {
  return METRIC_DEFINITIONS.filter((d) => keys.includes(d.key)).map((d) => ({
    key: d.key,
    names: d.names,
    unit: d.unit,
    betterWhen: d.betterWhen,
    points: pickOnePerPeriod(
      rows.filter((row) => row.key === d.key),
      granularity,
    ),
  }));
}

// Several documents can give a value for the same period (e.g. the Hungarian and the English report).
// The dashboard shows one; the others stay stored (ARCHITECTURE.md 4, Metrics).
function pickOnePerPeriod(
  rows: StoredMetric[],
  granularity: Granularity,
): MetricPoint[] {
  const best = new Map<string, StoredMetric>();
  for (const row of rows) {
    const period = `${row.document.periodYear}-${row.document.periodQuarter}`;
    const current = best.get(period);
    if (current === undefined || isBetter(row, current, granularity)) {
      best.set(period, row);
    }
  }
  return [...best.values()].sort(byPeriod).map(toPoint);
}

// Order of preference: a manually edited value; a non-null value from the matching report type;
// any non-null value; the most recently created document.
function isBetter(
  a: StoredMetric,
  b: StoredMetric,
  granularity: Granularity,
): boolean {
  const preferredType: DocumentType =
    granularity === 'quarter' ? 'QUARTERLY_REPORT' : 'ANNUAL_REPORT';
  const score = (m: StoredMetric) => [
    m.manuallyEdited ? 1 : 0,
    m.value !== null && m.document.type === preferredType ? 1 : 0,
    m.value !== null ? 1 : 0,
    m.document.createdAt.getTime(),
  ];
  const [scoreA, scoreB] = [score(a), score(b)];
  // Compare criterion by criterion; the first one that differs decides.
  const i = scoreA.findIndex((value, index) => value !== scoreB[index]);
  return i !== -1 && scoreA[i] > scoreB[i];
}

function byPeriod(a: StoredMetric, b: StoredMetric): number {
  return (
    a.document.periodYear - b.document.periodYear ||
    (a.document.periodQuarter ?? 0) - (b.document.periodQuarter ?? 0)
  );
}

export function toPoint(row: StoredMetric): MetricPoint {
  return {
    id: row.id,
    periodYear: row.document.periodYear,
    periodQuarter: row.document.periodQuarter,
    value: row.value,
    manuallyEdited: row.manuallyEdited,
    documentId: row.document.id,
    documentTitle: row.document.title,
    sourcePage: row.sourcePage,
    sourceSnippet: row.sourceSnippet,
  };
}
