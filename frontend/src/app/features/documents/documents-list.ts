import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth-store';
import type { DocumentType } from '../../core/api/documents';
import { DOCUMENT_TYPE_LABELS, formatPeriod } from './document-labels';
import { DocumentsStore } from './documents-store';
import { StatusBadge } from './status-badge';
import { UploadDialog } from './upload-dialog';
import { t } from '../../core/i18n/language';
import { type Text } from '../../core/i18n/hu';

export const POLL_INTERVAL_MS = 3000;

@Component({
  selector: 'app-documents-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, StatusBadge, UploadDialog],
  templateUrl: './documents-list.html',
  styleUrl: './documents-list.scss',
})
export class DocumentsList {
  protected readonly t = t;

  protected readonly store = inject(DocumentsStore);
  protected readonly authStore = inject(AuthStore);
  protected readonly uploadOpen = signal(false);

  protected readonly typeOptions = Object.entries(DOCUMENT_TYPE_LABELS) as [DocumentType, Text][];
  protected readonly typeLabels = DOCUMENT_TYPE_LABELS;
  protected readonly formatPeriod = formatPeriod;
  protected readonly hasFilters = computed(() =>
    Object.values(this.store.filters()).some((value) => value !== undefined),
  );

  constructor() {
    // While a document is still being processed, reload the list every few seconds.
    // Every reload sets a new array, which re-runs this effect and schedules the next one.
    // It stops when all documents are READY or FAILED, or when the component is destroyed.
    effect((onCleanup) => {
      const documents = this.store.documents;
      if (!documents.hasValue()) {
        return;
      }
      const pending = documents
        .value()
        .some((document) => document.status === 'UPLOADED' || document.status === 'PROCESSING');
      if (!pending) {
        return;
      }
      const timer = setTimeout(() => documents.reload(), POLL_INTERVAL_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected onTypeChange(value: string): void {
    this.store.setFilter('type', value ? (value as DocumentType) : undefined);
  }

  protected onYearChange(value: string): void {
    this.store.setFilter('year', value ? Number(value) : undefined);
  }

  protected onQuarterChange(value: string): void {
    this.store.setFilter('quarter', value ? Number(value) : undefined);
  }
}
