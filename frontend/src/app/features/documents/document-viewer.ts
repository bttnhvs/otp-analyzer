import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { DocumentsApi } from '../../core/api/documents';
import { AuthStore } from '../../core/auth/auth-store';
import { DOCUMENT_TYPE_LABELS, formatPeriod } from './document-labels';
import { DocumentsStore } from './documents-store';
import { StatusBadge } from './status-badge';

// Shows one document's PDF in the browser's built-in viewer. Route: /documents/:id?page=N
@Component({
  selector: 'app-document-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusBadge],
  templateUrl: './document-viewer.html',
  styleUrl: './document-viewer.scss',
})
export class DocumentViewer {
  private readonly api = inject(DocumentsApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly store = inject(DocumentsStore);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly authStore = inject(AuthStore);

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
  protected readonly objectUrl = signal<string | null>(null);

  protected readonly viewerUrl = computed(() => {
    const url = this.objectUrl();
    if (!url) {
      return null;
    }
    const page = Number(this.page());
    const fragment = Number.isInteger(page) && page > 0 ? `#page=${page}` : '';
    // Angular blocks unknown iframe sources. This one is safe: a blob: URL we created
    // from our own API response, not something taken from user input.
    return this.sanitizer.bypassSecurityTrustResourceUrl(url + fragment);
  });

  protected readonly notFound = computed(() => {
    const error = this.document.error() ?? this.file.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });

  constructor() {
    // The object URL keeps the PDF in memory until it is revoked. onCleanup runs when a new
    // file arrives and when the viewer is destroyed, so no URL outlives its page.
    effect((onCleanup) => {
      // value() throws while the resource is in an error state, so check hasValue() first.
      const blob = this.file.hasValue() ? this.file.value() : undefined;
      if (!blob) {
        this.objectUrl.set(null);
        return;
      }
      const url = URL.createObjectURL(blob);
      this.objectUrl.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }

  // Loads both again; only the failed one would be enough, but the two always belong together.
  protected retry(): void {
    this.document.reload();
    this.file.reload();
  }

  protected deleteDocument(): void {
    const title = this.document.value()?.title ?? 'this document';
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) {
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
              ? message
              : 'Could not delete the document. Try again.',
          );
        },
      });
  }
}
