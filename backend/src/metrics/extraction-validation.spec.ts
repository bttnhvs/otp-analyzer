import { validateExtraction } from './extraction-validation.js';

describe('validateExtraction', () => {
  const definition = { plausibleRange: { min: 0, max: 10 } };
  const sources = [
    {
      pageNumber: 4,
      content: 'Key figures\nNet interest  margin\n4.1%   3.9%',
    },
    { pageNumber: 7, content: 'Cost/income ratio 41%' },
  ];

  function validate(answer: unknown) {
    return validateExtraction(answer, definition, sources);
  }

  it('accepts a value whose snippet is on the cited page', () => {
    expect(
      validate({
        value: 4.1,
        pageNumber: 4,
        snippet: 'Net interest margin 4.1%',
      }),
    ).toEqual({
      ok: true,
      metric: {
        value: 4.1,
        sourcePage: 4,
        sourceSnippet: 'Net interest margin 4.1%',
      },
    });
  });

  it('ignores line breaks, repeated spaces and case in the snippet', () => {
    expect(
      validate({
        value: 4.1,
        pageNumber: 4,
        snippet: 'net interest margin 4.1%',
      }).ok,
    ).toBe(true);
  });

  it('stores "not found" as a missing value, not as zero', () => {
    const notFound = { value: null, sourcePage: null, sourceSnippet: null };

    expect(validate({ value: null, pageNumber: null, snippet: null })).toEqual({
      ok: true,
      metric: notFound,
    });
    expect(validate(null)).toEqual({ ok: true, metric: notFound });
  });

  it('rejects a value outside the plausible range', () => {
    expect(
      validate({ value: 41, pageNumber: 7, snippet: 'Cost/income ratio 41%' }),
    ).toEqual({
      ok: false,
      reason: 'value 41 is outside the plausible range 0…10',
    });
  });

  it('rejects a snippet that is not on the cited page', () => {
    expect(
      validate({
        value: 4.1,
        pageNumber: 7,
        snippet: 'Net interest margin 4.1%',
      }),
    ).toEqual({ ok: false, reason: 'the snippet is not on page 7' });
  });

  it('rejects a page that was not sent to the model', () => {
    expect(validate({ value: 4.1, pageNumber: 12, snippet: '4.1%' })).toEqual({
      ok: false,
      reason: 'page 12 was not in the excerpts',
    });
  });

  it('rejects answers of the wrong shape', () => {
    expect(validate('4.1').ok).toBe(false);
    expect(validate([4.1]).ok).toBe(false);
    expect(validate({ value: '4.1', pageNumber: 4, snippet: '4.1%' }).ok).toBe(
      false,
    );
    expect(validate({ value: 4.1, pageNumber: 4, snippet: null }).ok).toBe(
      false,
    );
    expect(validate({ value: 4.1, pageNumber: 4, snippet: '  ' }).ok).toBe(
      false,
    );
  });
});
