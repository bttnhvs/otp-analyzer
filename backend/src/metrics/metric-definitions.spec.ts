import { METRIC_DEFINITIONS, METRIC_KEYS } from './metric-definitions.js';

describe('METRIC_DEFINITIONS', () => {
  it('lists the metrics of SPEC.md 5.4', () => {
    expect(METRIC_KEYS).toEqual([
      'PROFIT_AFTER_TAX',
      'ROE',
      'NIM',
      'COST_INCOME',
      'RISK_COST_RATE',
      'CET1',
      'STAGE3_RATIO',
      'CLOSING_PRICE',
      'EPS',
      'BOOK_VALUE_PER_SHARE',
    ]);
  });

  it('does not judge the share price', () => {
    expect(
      METRIC_DEFINITIONS.filter((d) => d.betterWhen === null).map((d) => d.key),
    ).toEqual(['CLOSING_PRICE']);
  });

  it('has a unique key, both names, a basis and a valid range for every metric', () => {
    expect(new Set(METRIC_KEYS).size).toBe(METRIC_KEYS.length);
    for (const definition of METRIC_DEFINITIONS) {
      expect(definition.names.hu, definition.key).not.toBe('');
      expect(definition.names.en, definition.key).not.toBe('');
      expect(definition.basis, definition.key).not.toBe('');
      expect(definition.plausibleRange.min, definition.key).toBeLessThan(
        definition.plausibleRange.max,
      );
    }
  });
});
