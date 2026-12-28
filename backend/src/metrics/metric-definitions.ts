// The metrics extracted from reports (SPEC.md 5.4). This file is the only place that knows them:
// another company or document domain needs a new list here, not changes across the code.

export type MetricUnit = 'HUF bn' | '%';

// 'period': a flow over the reporting period (quarter, or full year in an annual report), e.g. profit.
// 'end-of-period': a balance at the last day of the period, e.g. a capital ratio.
export type MetricTiming = 'period' | 'end-of-period';

export interface MetricDefinition {
  key: string;
  names: { hu: string; en: string };
  unit: MetricUnit;
  timing: MetricTiming;
  // Which of the figures in a report is meant. OTP reports many figures both for the quarter and year-to-date,
  // adjusted and as accounted; this text goes into the extraction prompt so the series stays comparable.
  basis: string;
  // The start of the metric's row in OTP's English report tables, used to find the right table
  // (MetricExtractionService.findSources).
  rowLabel: string;
  // Values outside this range are treated as extraction errors and stored as missing (ARCHITECTURE.md 5.3).
  // Wide on purpose: it catches a misread number (e.g. HUF million read as billion), not an unusual quarter.
  plausibleRange: { min: number; max: number };
}

export const METRIC_DEFINITIONS = [
  {
    key: 'PROFIT_AFTER_TAX',
    names: {
      hu: 'Korrigált adózott eredmény',
      en: 'Adjusted profit after tax',
    },
    rowLabel: 'Consolidated adjusted profit after tax',
    unit: 'HUF bn',
    timing: 'period',
    basis: 'Consolidated, adjusted, for the period itself (not year-to-date)',
    // Annual reports give the full year, so the upper bound is well above a quarterly profit.
    plausibleRange: { min: -1000, max: 5000 },
  },
  {
    key: 'ROE',
    names: {
      hu: 'Sajáttőke-arányos megtérülés (ROE)',
      en: 'Return on equity (ROE)',
    },
    rowLabel: 'ROE (from adjusted profit after tax)',
    unit: '%',
    timing: 'period',
    basis: 'Consolidated, adjusted, for the period (annualized, as reported)',
    plausibleRange: { min: -50, max: 60 },
  },
  {
    key: 'NIM',
    names: { hu: 'Nettó kamatmarzs', en: 'Net interest margin' },
    rowLabel: 'Net interest margin',
    unit: '%',
    timing: 'period',
    basis: 'Consolidated, for the period (annualized, as reported)',
    plausibleRange: { min: 0, max: 10 },
  },
  {
    key: 'COST_INCOME',
    names: { hu: 'Kiadás/bevétel arány', en: 'Cost/income ratio' },
    rowLabel: 'Cost/income ratio',
    unit: '%',
    timing: 'period',
    basis: 'Consolidated, adjusted, for the period',
    plausibleRange: { min: 0, max: 150 },
  },
  {
    key: 'RISK_COST_RATE',
    names: { hu: 'Kockázati költség ráta', en: 'Credit risk cost rate' },
    rowLabel: 'Provision for impairment on loan',
    unit: '%',
    timing: 'period',
    basis: 'Consolidated, for the period (annualized, as reported)',
    // Negative when provisions are released.
    plausibleRange: { min: -5, max: 10 },
  },
  {
    key: 'CET1',
    names: { hu: 'CET1 ráta', en: 'CET1 ratio' },
    rowLabel: "Common Equity Tier 1 ('CET1')",
    unit: '%',
    timing: 'end-of-period',
    basis: 'Consolidated, at the end of the period',
    plausibleRange: { min: 0, max: 40 },
  },
  {
    key: 'STAGE3_RATIO',
    names: { hu: 'Stage 3 hitelek aránya', en: 'Stage 3 loan ratio' },
    rowLabel: 'Stage 3 loans under IFRS 9/gross customer loans',
    unit: '%',
    timing: 'end-of-period',
    basis:
      'Consolidated, gross Stage 3 loans as a share of gross loans, at the end of the period',
    plausibleRange: { min: 0, max: 30 },
  },
] as const satisfies readonly MetricDefinition[];

// 'PROFIT_AFTER_TAX' | 'ROE' | … : derived from the list, so a typo in a key is a compile error.
export type MetricKey = (typeof METRIC_DEFINITIONS)[number]['key'];

export const METRIC_KEYS: MetricKey[] = METRIC_DEFINITIONS.map((d) => d.key);
