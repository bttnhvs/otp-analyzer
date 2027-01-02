import type { DocumentDto, DocumentStatus, DocumentType } from '../../core/api/documents';
import { type Text } from '../../core/i18n/hu';

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, Text> = {
  QUARTERLY_REPORT: 'Quarterly report',
  ANNUAL_REPORT: 'Annual report',
  INVESTOR_PRESENTATION: 'Investor presentation',
  ANNOUNCEMENT: 'Announcement',
  OTHER: 'Other',
};

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, Text> = {
  UPLOADED: 'Uploaded',
  PROCESSING: 'Processing',
  READY: 'Ready',
  FAILED: 'Failed',
};

// "2026 Q1" for a quarter, "2026" for a whole year.
export function formatPeriod(document: Pick<DocumentDto, 'periodYear' | 'periodQuarter'>): string {
  return document.periodQuarter
    ? `${document.periodYear} Q${document.periodQuarter}`
    : `${document.periodYear}`;
}
