import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { DocumentType } from '../../core/api/documents';
import { DOCUMENT_TYPE_LABELS, formatPeriod } from './document-labels';
import { DocumentsStore } from './documents-store';
import { StatusBadge } from './status-badge';
import { UploadDialog } from './upload-dialog';

@Component({
  selector: 'app-documents-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, StatusBadge, UploadDialog],
  templateUrl: './documents-list.html',
  styleUrl: './documents-list.scss',
})
export class DocumentsList {
  protected readonly store = inject(DocumentsStore);
  protected readonly uploadOpen = signal(false);

  protected readonly typeOptions = Object.entries(DOCUMENT_TYPE_LABELS) as [DocumentType, string][];
  protected readonly typeLabels = DOCUMENT_TYPE_LABELS;
  protected readonly formatPeriod = formatPeriod;
  protected readonly hasFilters = computed(() =>
    Object.values(this.store.filters()).some((value) => value !== undefined),
  );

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
