import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { DocumentsApi } from '../../core/api/documents';
import { DOCUMENT_TYPE_LABELS, formatPeriod } from './document-labels';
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
}
