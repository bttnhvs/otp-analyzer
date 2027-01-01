import {
  METRIC_DEFINITIONS,
  type MetricKey,
  type MetricUnit,
} from '../metrics/metric-definitions.js';

// What a rule can watch: the two valuation ratios, or any metric from the reports.
export type RatioSubject = 'PRICE_TO_BOOK' | 'PRICE_TO_EARNINGS';
export type RuleSubject = RatioSubject | MetricKey;

export interface RuleSubjectDefinition {
  key: RuleSubject;
  names: { hu: string; en: string };
  unit: MetricUnit | null; // null: a ratio has no unit
}

export const RULE_SUBJECTS: RuleSubjectDefinition[] = [
  {
    key: 'PRICE_TO_BOOK',
    names: { hu: 'Ár / könyv szerinti érték (P/B)', en: 'Price / book (P/B)' },
    unit: null,
  },
  {
    key: 'PRICE_TO_EARNINGS',
    names: { hu: 'Ár / nyereség (P/E)', en: 'Price / earnings (P/E)' },
    unit: null,
  },
  ...METRIC_DEFINITIONS.map(({ key, names, unit }) => ({ key, names, unit })),
];

export const RULE_SUBJECT_KEYS: RuleSubject[] = RULE_SUBJECTS.map((s) => s.key);
