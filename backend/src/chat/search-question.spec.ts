import {
  addEnglishTerms,
  findQuarters,
  withoutNumbers,
} from './search-question.js';

describe('addEnglishTerms', () => {
  it('adds how the reports say the Hungarian terms, whatever their ending', () => {
    expect(addEnglishTerms('Miért csökkent a kamatmarzsa Szerbiában?')).toBe(
      'Miért csökkent a kamatmarzsa Szerbiában? (net interest margin, interest, Serbia)',
    );
  });

  it('leaves an English question as it is', () => {
    const question = 'Why did the net interest margin fall in Serbia?';
    expect(addEnglishTerms(question)).toBe(question);
  });
});

describe('withoutNumbers', () => {
  it('removes numbers, but keeps names with a digit', () => {
    const text = 'CET1 from 17.6% to 17,8% in 9M 2026';
    expect(withoutNumbers(text).split(/\s+/)).toEqual([
      'CET1',
      'from',
      'to',
      'in',
      '9M',
      '',
    ]);
  });
});

describe('findQuarters', () => {
  it.each([
    'What was the ROE in 3Q 2026?',
    'What was the ROE in Q3 2026?',
    'Mekkora volt a ROE 2026 Q3-ban?',
    'What was the ROE in the third quarter of 2026?',
    'Mekkora volt a ROE 2026 harmadik negyedévében?',
    'Mekkora volt a ROE 2026. 3. negyedévében?',
  ])('reads the quarter from "%s"', (question) => {
    expect(findQuarters(question)).toEqual([{ year: 2026, quarter: 3 }]);
  });

  it('finds several quarters, each once', () => {
    expect(findQuarters('3Q 2026 vs 2025 Q3, mainly Q3 2026')).toEqual([
      { year: 2026, quarter: 3 },
      { year: 2025, quarter: 3 },
    ]);
  });

  it('finds none in a question about a year or the first nine months', () => {
    expect(findQuarters('How was 2025? And the first 9M 2026?')).toEqual([]);
  });
});
