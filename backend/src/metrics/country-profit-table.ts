// Reads the table "Consolidated profit after tax breakdown by segments" of OTP's quarterly reports.
// Plain code, no LLM: the table has the same layout in every report, and its rows must add up to the
// group's profit, so a misread number is noticed instead of shown.

// Where the table starts. Also used to find its chunk in the database.
export const TABLE_HEADING = 'PROFIT AFTER TAX BREAKDOWN BY SEGMENTS';

const TOTAL_LABELS = [
  'Consolidated adjusted profit after tax',
  'Consolidated adjusted after tax profit', // 2024 Q1
];

// In the order of the report. rows: the labels of the table rows that belong to the entry.
export const COUNTRIES = [
  { key: 'HUNGARY', name: 'Hungary (OTP Core)', rows: ['OTP Core (Hungary)'] },
  { key: 'BULGARIA', name: 'Bulgaria', rows: ['DSK Group (Bulgaria)'] },
  { key: 'SLOVENIA', name: 'Slovenia', rows: ['OTP Bank Slovenia'] },
  { key: 'CROATIA', name: 'Croatia', rows: ['OBH (Croatia)'] },
  { key: 'SERBIA', name: 'Serbia', rows: ['OTP Bank Serbia'] },
  {
    key: 'UZBEKISTAN',
    name: 'Uzbekistan',
    rows: ['Ipoteka Bank (Uzbekistan)'],
  },
  { key: 'UKRAINE', name: 'Ukraine', rows: ['OTP Bank Ukraine'] },
  { key: 'MONTENEGRO', name: 'Montenegro', rows: ['CKB Group (Montenegro)'] },
  { key: 'ALBANIA', name: 'Albania', rows: ['OTP Bank Albania'] },
  { key: 'MOLDOVA', name: 'Moldova', rows: ['OTP Bank Moldova'] },
  { key: 'RUSSIA', name: 'Russia', rows: ['OTP Bank Russia'] },
  { key: 'ROMANIA', name: 'Romania', rows: ['OTP Bank Romania'] }, // sold in 2024
  {
    key: 'OTHER',
    name: 'Other and eliminations',
    rows: [
      'Leasing',
      'Asset Management',
      'Other Hungarian Subsidiaries',
      'Other Foreign Subsidiaries',
      'Eliminations',
    ],
  },
] as const;

export type CountryKey = (typeof COUNTRIES)[number]['key'];

export interface CountryRow {
  country: CountryKey;
  value: number; // HUF bn
  snippet: string;
}

export type CountryTable =
  { ok: true; rows: CountryRow[] } | { ok: false; reason: string };

// The rows are rounded to a million each, so their sum can differ from the total by a few millions.
const ROUNDING_TOLERANCE = 10;

export function parseCountryTable(
  text: string,
  period: { year: number; quarter: number },
): CountryTable {
  const flat = text.replace(/\s+/g, ' ');
  const start = flat.indexOf(TABLE_HEADING);
  if (start === -1) {
    return { ok: false, reason: 'no table' };
  }
  const table = flat.slice(start);

  // "… in HUF million 9M 2025 9M 2026 Y-o-Y 3Q 2025 2025 2Q 2026 3Q 2026 Q-o-Q Y-o-Y Consolidated profit …"
  const header = /in HUF million (.*?) Consolidated/.exec(table)?.[1] ?? '';
  const columns = header.match(/(?:\d[QHM] )?20\d\d/g) ?? [];
  if (columns.at(-1) !== `${period.quarter}Q ${period.year}`) {
    return { ok: false, reason: `unexpected columns: ${header.slice(0, 120)}` };
  }

  const total = TOTAL_LABELS.map((label) =>
    readRow(table, label, columns.length),
  ).find((row) => row !== null);
  if (!total) {
    return { ok: false, reason: 'no group total' };
  }

  let sum = 0;
  const rows: CountryRow[] = [];
  for (const { key, rows: labels } of COUNTRIES) {
    const found = labels
      .map((label) => readRow(table, label, columns.length))
      .filter((row) => row !== null);
    if (found.length > 0) {
      const millions = found.reduce((acc, row) => acc + row.value, 0);
      sum += millions;
      rows.push({
        country: key,
        value: millions / 1000,
        snippet: found.map((row) => row.text).join('; '),
      });
    }
  }
  if (Math.abs(sum - total.value) > ROUNDING_TOLERANCE) {
    return {
      ok: false,
      reason: `the rows add up to ${sum}, the group total is ${total.value}`,
    };
  }
  return { ok: true, rows };
}

// The newest quarter's value of one row, in HUF million: the last of the value columns.
// null when the row is not there or has an empty cell. An empty cell leaves no trace in the PDF's text,
// so with fewer numbers than columns nobody can tell which column each number belongs to.
function readRow(
  table: string,
  label: string,
  columnCount: number,
): { value: number; text: string } | null {
  const start = table.indexOf(label);
  if (start === -1) {
    return null;
  }
  // The label, its footnote number, then the cells: "DSK Group (Bulgaria)3 153,611 163,266 6% …"
  const match = /^\d* ((?:(?:-?\d[\d,]*(?:\.\d+)?%?|-)(?: |$))+)/.exec(
    table.slice(start + label.length),
  );
  if (!match) {
    return null;
  }
  const cells = match[1].trim().split(' ');
  const text = `${label} ${cells.join(' ')}`;
  const numbers = cells.filter((cell) => cell !== '-' && !cell.endsWith('%'));
  if (numbers.length === columnCount) {
    return { value: toNumber(numbers.at(-1)!), text };
  }
  // "-" stands for zero in a value column, but also for a meaningless percentage.
  // Only when all of them are needed to fill the value columns are they values.
  const values = cells.filter((cell) => !cell.endsWith('%'));
  return values.length === columnCount
    ? { value: toNumber(values.at(-1)!), text }
    : null;
}

function toNumber(cell: string): number {
  return cell === '-' ? 0 : Number(cell.replaceAll(',', ''));
}
