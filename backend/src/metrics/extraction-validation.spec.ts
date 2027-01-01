import { containsNumber, validateExtraction } from './extraction-validation.js';
import type { MetricDefinition } from './metric-definitions.js';

type Definition = Pick<MetricDefinition, 'unit' | 'plausibleRange'>;

describe('validateExtraction', () => {
  const percent: Definition = {
    unit: '%',
    plausibleRange: { min: 0, max: 10 },
  };
  const amount: Definition = {
    unit: 'HUF bn',
    plausibleRange: { min: -1000, max: 5000 },
  };
  const sources = [
    {
      pageNumber: 4,
      content:
        'Net interest margin\n(adjusted),\nconsolidated\nThe net interest margin shall be calculated…\n3.66% 3.65% 4.30%',
    },
    {
      pageNumber: 7,
      content:
        'in HUF million\nConsolidated adjusted profit after tax 239,962 249,735 267,930',
    },
  ];

  function validate(answer: unknown, definition: Definition = percent) {
    return validateExtraction(answer, definition, sources);
  }

  const nim = {
    value: 4.3,
    reportedUnit: '%',
    pageNumber: 4,
    snippet: 'Net interest margin (adjusted), consolidated ... 4.30%',
  };

  it('accepts a quote that leaves out words, and stores the value with its evidence', () => {
    expect(validate(nim)).toEqual({
      ok: true,
      metric: {
        value: 4.3,
        sourcePage: 4,
        sourceSnippet: 'Net interest margin (adjusted), consolidated ... 4.30%',
      },
    });
  });

  it('stores an amount per share in HUF, and rejects it misread as a decimal', () => {
    const price: Definition = {
      unit: 'HUF',
      plausibleRange: { min: 1000, max: 500_000 },
    };
    const page = [
      { pageNumber: 2, content: 'Closing price (HUF) 25,000 35,100 35,420' },
    ];
    const answer = {
      value: 35420,
      reportedUnit: 'HUF',
      pageNumber: 2,
      snippet: 'Closing price (HUF) ... 35,420',
    };

    expect(validateExtraction(answer, price, page)).toMatchObject({
      ok: true,
      metric: { value: 35420, sourcePage: 2 },
    });
    expect(
      validateExtraction({ ...answer, value: 35.42 }, price, page).ok,
    ).toBe(false);
    expect(
      validateExtraction(
        { ...answer, reportedUnit: 'HUF million' },
        price,
        page,
      ).ok,
    ).toBe(false);
  });

  it('converts HUF million to HUF billion in code', () => {
    const result = validate(
      {
        value: 267930,
        reportedUnit: 'HUF million',
        pageNumber: 7,
        snippet: 'Consolidated adjusted profit after tax | 249,735 | 267,930',
      },
      amount,
    );

    expect(result).toEqual({
      ok: true,
      metric: expect.objectContaining({ value: 267.93 }) as unknown,
    });
  });

  it('rejects a unit that does not fit the metric', () => {
    expect(validate({ ...nim, reportedUnit: 'HUF million' })).toEqual({
      ok: false,
      reason: 'a value in HUF million cannot be stored in %',
    });
    expect(validate({ ...nim, reportedUnit: 'EUR' }).ok).toBe(false);
  });

  it('stores "not found" as a missing value, not as zero', () => {
    const notFound = { value: null, sourcePage: null, sourceSnippet: null };

    expect(
      validate({
        value: null,
        reportedUnit: null,
        pageNumber: null,
        snippet: null,
      }),
    ).toEqual({ ok: true, metric: notFound });
    expect(validate(null)).toEqual({ ok: true, metric: notFound });
  });

  it('rejects a made-up number that is not on the page', () => {
    expect(
      validate({ ...nim, value: 4.5, snippet: 'Net interest margin 4.5%' }),
    ).toEqual({ ok: false, reason: '4.5 is not on page 4' });
  });

  it('rejects a snippet without the number, or with words from elsewhere', () => {
    expect(validate({ ...nim, snippet: 'Net interest margin' })).toEqual({
      ok: false,
      reason: '4.3 is not in the snippet',
    });
    expect(
      validate({
        ...nim,
        snippet: 'Return on equity of the Ukrainian bank 4.30%',
      }),
    ).toEqual({ ok: false, reason: 'the snippet is not on page 4' });
  });

  it('rejects a page that was not sent to the model', () => {
    expect(validate({ ...nim, pageNumber: 12 })).toEqual({
      ok: false,
      reason: 'page 12 was not in the excerpts',
    });
  });

  it('rejects a value outside the plausible range after conversion', () => {
    expect(
      validate(
        {
          value: 267930,
          reportedUnit: 'HUF billion',
          pageNumber: 7,
          snippet: 'profit after tax 267,930',
        },
        amount,
      ),
    ).toEqual({
      ok: false,
      reason: 'value 267930 is outside the plausible range -1000…5000',
    });
  });

  it('rejects answers of the wrong shape', () => {
    expect(validate('4.3').ok).toBe(false);
    expect(validate([4.3]).ok).toBe(false);
    expect(validate({ ...nim, value: '4.3' }).ok).toBe(false);
    expect(validate({ ...nim, snippet: null }).ok).toBe(false);
  });
});

describe('containsNumber', () => {
  it('reads English and Hungarian notation', () => {
    expect(containsNumber('profit 267,930', 267930)).toBe(true);
    expect(containsNumber('profit 267\u00a0930', 267930)).toBe(true);
    expect(containsNumber('eredmény 267.930', 267930)).toBe(true);
    expect(containsNumber('margin 4.30%', 4.3)).toBe(true);
    expect(containsNumber('kamatmarzs 4,3%', 4.3)).toBe(true);
  });

  it('ignores the sign, which reports also write as brackets', () => {
    expect(containsNumber('risk cost rate (0.17%)', -0.17)).toBe(true);
  });

  it('keeps table columns apart', () => {
    expect(containsNumber('239,962 249,735 267,930', 249735)).toBe(true);
  });

  it('does not match a different number', () => {
    expect(containsNumber('margin 4.35%', 4.3)).toBe(false);
    expect(containsNumber('profit 267,931', 267930)).toBe(false);
  });
});
