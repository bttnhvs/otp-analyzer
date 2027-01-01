// The metrics extracted from reports (SPEC.md 5.4). This file is the only place that knows them:
// another company or document domain needs a new list here, not changes across the code.

// 'HUF' is for amounts per share.
export type MetricUnit = 'HUF bn' | 'HUF' | '%';

// 'period': a flow over the reporting period (quarter, or full year in an annual report), e.g. profit.
// 'end-of-period': a balance at the last day of the period, e.g. a capital ratio.
export type MetricTiming = 'period' | 'end-of-period';

export interface MetricDefinition {
  key: string;
  names: { hu: string; en: string };
  unit: MetricUnit;
  timing: MetricTiming;
  // Which direction is favourable for the bank. null for the share price: whether a higher price is good
  // depends on the reader, and saying so would be close to investment advice.
  betterWhen: 'higher' | 'lower' | null;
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
    betterWhen: 'higher',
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
    betterWhen: 'higher',
    basis: 'Consolidated, adjusted, for the period (annualized, as reported)',
    plausibleRange: { min: -50, max: 60 },
  },
  {
    key: 'NIM',
    names: { hu: 'Nettó kamatmarzs', en: 'Net interest margin' },
    rowLabel: 'Net interest margin',
    unit: '%',
    timing: 'period',
    betterWhen: 'higher',
    basis: 'Consolidated, for the period (annualized, as reported)',
    plausibleRange: { min: 0, max: 10 },
  },
  {
    key: 'COST_INCOME',
    names: { hu: 'Kiadás/bevétel arány', en: 'Cost/income ratio' },
    rowLabel: 'Cost/income ratio',
    unit: '%',
    timing: 'period',
    betterWhen: 'lower',
    basis: 'Consolidated, adjusted, for the period',
    plausibleRange: { min: 0, max: 150 },
  },
  {
    key: 'RISK_COST_RATE',
    names: { hu: 'Kockázati költség ráta', en: 'Credit risk cost rate' },
    rowLabel: 'Provision for impairment on loan',
    unit: '%',
    timing: 'period',
    betterWhen: 'lower',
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
    betterWhen: 'higher',
    basis: 'Consolidated, at the end of the period',
    plausibleRange: { min: 0, max: 40 },
  },
  {
    key: 'STAGE3_RATIO',
    names: { hu: 'Stage 3 hitelek aránya', en: 'Stage 3 loan ratio' },
    rowLabel: 'Stage 3 loans under IFRS 9/gross customer loans',
    unit: '%',
    timing: 'end-of-period',
    betterWhen: 'lower',
    basis:
      'Consolidated, gross Stage 3 loans as a share of gross loans, at the end of the period',
    plausibleRange: { min: 0, max: 30 },
  },
  // The share data at the end of the group's main table: what the valuation ratios are calculated from.
  {
    key: 'CLOSING_PRICE',
    names: { hu: 'Részvény záróára', en: 'Closing share price' },
    // The rows "Highest closing price" and "Lowest closing price" do not match: the search is case-sensitive.
    rowLabel: 'Closing price (HUF)',
    unit: 'HUF',
    timing: 'end-of-period',
    betterWhen: null,
    basis:
      'Closing price of one OTP share on the last trading day of the period (not the highest or lowest)',
    // The lower bounds also reject "35,420" misread as 35.42.
    plausibleRange: { min: 1000, max: 500_000 },
  },
  {
    key: 'EPS',
    names: {
      hu: 'Egy részvényre jutó korrigált nyereség (EPS)',
      en: 'Adjusted earnings per share (EPS)',
    },
    rowLabel: 'EPS diluted (HUF) (from adjusted profit after tax)',
    unit: 'HUF',
    timing: 'period',
    betterWhen: 'higher',
    basis:
      'Consolidated, diluted, from adjusted profit after tax, for the period itself (not year-to-date)',
    // Negative in a quarter with a loss.
    plausibleRange: { min: -10_000, max: 50_000 },
  },
  {
    key: 'BOOK_VALUE_PER_SHARE',
    names: {
      hu: 'Egy részvényre jutó saját tőke',
      en: 'Book value per share',
    },
    rowLabel: 'Book Value Per Share (HUF)',
    unit: 'HUF',
    timing: 'end-of-period',
    betterWhen: 'higher',
    basis:
      'Consolidated, at the end of the period, not the tangible book value',
    plausibleRange: { min: 1000, max: 500_000 },
  },
] as const satisfies readonly MetricDefinition[];

// 'PROFIT_AFTER_TAX' | 'ROE' | … : derived from the list, so a typo in a key is a compile error.
export type MetricKey = (typeof METRIC_DEFINITIONS)[number]['key'];

export const METRIC_KEYS: MetricKey[] = METRIC_DEFINITIONS.map((d) => d.key);
