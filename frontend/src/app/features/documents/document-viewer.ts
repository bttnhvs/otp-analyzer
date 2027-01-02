import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { DocumentsApi } from '../../core/api/documents';
import { AuthStore } from '../../core/auth/auth-store';
import { objectUrl, pdfPageUrl } from '../../shared/object-url';
import { PdfPage } from '../../shared/pdf-page';
import { EMBEDS_PDF } from '../../shared/pdf-renderer';
import { DOCUMENT_TYPE_LABELS, formatPeriod } from './document-labels';
import { DocumentsStore } from './documents-store';
import { StatusBadge } from './status-badge';
import { t, translateServerText } from '../../core/i18n/language';

// Shows one document's PDF: in the browser's built-in viewer, or page by page on a phone. Route: /documents/:id?page=N
@Component({
  selector: 'app-document-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPage, RouterLink, StatusBadge],
  templateUrl: './document-viewer.html',
  styleUrl: './document-viewer.scss',
})
export class DocumentViewer {
  protected readonly t = t;

  private readonly api = inject(DocumentsApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly store = inject(DocumentsStore);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly authStore = inject(AuthStore);
  protected readonly embedsPdf = inject(EMBEDS_PDF);

  // Bound from the route by withComponentInputBinding(): :id and the optional ?page= query param.
  readonly id = input.required<string>();
  readonly page = input<string>();

  protected readonly typeLabels = DOCUMENT_TYPE_LABELS;
  protected readonly formatPeriod = formatPeriod;

  protected readonly document = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.get(params),
  });

  protected readonly file = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.file(params),
  });

  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  // A blob: URL pointing at the downloaded PDF in browser memory.
  // value() throws while the resource is in an error state, so check hasValue() first.
  protected readonly objectUrl = objectUrl(() =>
    this.file.hasValue() ? this.file.value() : undefined,
  );

  // null when ?page= is missing or not a page number.
  protected readonly pageNumber = computed(() => {
    const page = Number(this.page());
    return Number.isInteger(page) && page > 0 ? page : null;
  });

  protected readonly viewerUrl = computed(() => {
    const url = this.objectUrl();
    const page = this.pageNumber();
    return url && pdfPageUrl(this.sanitizer, url, page === null ? null : `${page}`);
  });

  protected readonly notFound = computed(() => {
    const error = this.document.error() ?? this.file.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });

  // Loads both again; only the failed one would be enough, but the two always belong together.
  protected retry(): void {
    this.document.reload();
    this.file.reload();
  }

  protected deleteDocument(): void {
    const title = this.document.value()?.title ?? t('this document');
    if (!confirm(t('Delete "{title}"? This cannot be undone.', { title }))) {
      return;
    }
    this.deleting.set(true);
    this.deleteError.set(null);
    this.api
      .remove(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          // The list lives in a root store and keeps its last result, so refresh it before going back.
          this.store.documents.reload();
          void this.router.navigate(['/documents']);
        },
        error: (err: HttpErrorResponse) => {
          this.deleting.set(false);
          // 403: the demo account; its message is written for the user.
          const message: unknown = err.error?.message;
          this.deleteError.set(
            err.status === 403 && typeof message === 'string'
              ? translateServerText(message)
              : t('Could not delete the document. Try again.'),
          );
        },
      });
  }
}
