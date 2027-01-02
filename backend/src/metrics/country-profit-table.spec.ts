import { TABLE_2024_Q4, TABLE_2026_Q3 } from '../../test/country-tables.js';
import { parseCountryTable } from './country-profit-table.js';

function parse(text: string, year: number, quarter: number) {
  const table = parseCountryTable(text, { year, quarter });
  if (!table.ok) {
    throw new Error(table.reason);
  }
  return Object.fromEntries(table.rows.map((row) => [row.country, row.value]));
}

describe('parseCountryTable', () => {
  it('reads the newest quarter in HUF bn, not the year to date or the full year', () => {
    expect(parse(TABLE_2026_Q3, 2026, 3)).toEqual({
      HUNGARY: 124.292,
      BULGARIA: 59.927,
      SLOVENIA: 1.688,
      CROATIA: 9.749,
      SERBIA: 15.477,
      UZBEKISTAN: 15.153,
      UKRAINE: 8.251,
      MONTENEGRO: 5.865,
      ALBANIA: 3.861,
      MOLDOVA: 2.469,
      RUSSIA: 51.364,
      OTHER: 56.88, // leasing, asset management, other subsidiaries and eliminations
    });
  });

  it('leaves out a country with an empty cell instead of taking the number next to it', () => {
    const countries = parse(TABLE_2024_Q4, 2024, 4);

    expect(countries).not.toHaveProperty('ROMANIA');
    expect(countries.UKRAINE).toBe(-1.085);
  });

  it('reads "-" as zero in a value column and ignores it as a percentage', () => {
    const table = TABLE_2026_Q3.replace(
      '2,469 24% -9%',
      '2,469 24% -9%\nOTP Bank Romania10 2,050 - 1,907 2,050 - -',
    ).replace('42,394 217%', '42,394 -');
    const countries = parse(table, 2026, 3);

    expect(countries.ROMANIA).toBe(0);
    expect(countries.OTHER).toBe(56.88);
  });

  it('keeps the table row as evidence', () => {
    const table = parseCountryTable(TABLE_2026_Q3, { year: 2026, quarter: 3 });

    expect(table.ok && table.rows[1].snippet).toBe(
      'DSK Group (Bulgaria) 153,611 163,266 6% 50,238 211,269 59,549 59,927 1% 19%',
    );
  });

  it('rejects the table when the rows do not add up to the group total', () => {
    const table = TABLE_2026_Q3.replace('59,927', '95,927');

    expect(parseCountryTable(table, { year: 2026, quarter: 3 })).toEqual({
      ok: false,
      reason: 'the rows add up to 390976, the group total is 354976',
    });
  });

  it('rejects a table of another quarter and a text without the table', () => {
    const period = { year: 2026, quarter: 2 };

    expect(parseCountryTable(TABLE_2026_Q3, period).ok).toBe(false);
    expect(parseCountryTable('Key figures', period).ok).toBe(false);
  });
});
