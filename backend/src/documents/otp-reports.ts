import type { DocumentType } from '../generated/prisma/enums.js';

// A public report that `npm run import:reports` downloads and processes.
export interface ReportSource {
  title: string;
  type: DocumentType;
  periodYear: number;
  periodQuarter: number | null;
  language: 'hu' | 'en';
  url: string;
}

const BASE_URL = 'https://www.otpgroup.info/static/sw/file';
// OTP publishes its reports in this folder since the 2026 Q2 one.
const NEW_BASE_URL = 'https://www.otpgroup.info/static/investor-relations';

// OTP Bank's quarterly results reports in English, from the investor relations announcements
// (https://www.otpgroup.info/investor-relations/announcements). The Q2, Q3 and Q4 reports also show
// half-year, nine-month and full-year figures; the quarter's own columns are the ones extracted.
// A new quarter is one more line here.
export const OTP_REPORTS: ReportSource[] = [
  quarterly(2024, 1),
  quarterly(2024, 2),
  quarterly(2024, 3),
  quarterly(2024, 4),
  quarterly(2025, 1),
  quarterly(2025, 2),
  quarterly(2025, 3),
  quarterly(2025, 4),
  quarterly(2026, 1),
  quarterly(2026, 2, NEW_BASE_URL),
  quarterly(2026, 3, NEW_BASE_URL),
];

function quarterly(
  year: number,
  quarter: number,
  baseUrl = BASE_URL,
): ReportSource {
  return {
    title: `OTP Bank ${quarter}Q ${year} results`,
    type: 'QUARTERLY_REPORT',
    periodYear: year,
    periodQuarter: quarter,
    language: 'en',
    url: `${baseUrl}/OTP_${year}${quarter}Q_e_final.pdf`,
  };
}
