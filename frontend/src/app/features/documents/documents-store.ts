import { Injectable, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DocumentsApi, type DocumentFilters } from '../../core/api/documents';

// State of the documents feature. Kept in root, so the filters survive leaving and reopening the page.
@Injectable({ providedIn: 'root' })
export class DocumentsStore {
  private readonly api = inject(DocumentsApi);

  readonly filters = signal<DocumentFilters>({});

  // Reloads by itself whenever the filters change.
  readonly documents = rxResource({
    params: () => this.filters(),
    stream: ({ params }) => this.api.list(params),
  });

  setFilter<K extends keyof DocumentFilters>(key: K, value: DocumentFilters[K]): void {
    this.filters.update((filters) => ({ ...filters, [key]: value }));
  }

  clearFilters(): void {
    this.filters.set({});
  }
}
