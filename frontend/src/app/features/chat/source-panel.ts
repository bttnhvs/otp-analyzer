import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import type { CitationDto } from '../../core/api/conversations';
import { DocumentsApi } from '../../core/api/documents';
import { objectUrl, pdfPageUrl } from '../../shared/object-url';
import { PdfPage } from '../../shared/pdf-page';
import { EMBEDS_PDF } from '../../shared/pdf-renderer';
import { formatPeriod } from '../documents/document-labels';
import { t } from '../../core/i18n/language';

// In percent. An A4 page about fills the panel. Fitting to the width (view=FitH) does not work:
// the viewer measures the widest page, and the reports have landscape pages.
const ZOOM = 52;

// The cited page of a report, shown next to the answer.
@Component({
  selector: 'app-source-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPage, RouterLink],
  host: { role: 'region', 'aria-labelledby': 'source-title', '(keydown.escape)': 'close()' },
  templateUrl: './source-panel.html',
  styleUrl: './source-panel.scss',
})
export class SourcePanel {
  protected readonly t = t;

  private readonly documentsApi = inject(DocumentsApi);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly embedsPdf = inject(EMBEDS_PDF);

  readonly citation = input.required<CitationDto>();
  readonly closed = output<void>();

  // A computed signal only notifies when its value changes, so another page of the same report
  // does not download the file again.
  private readonly documentId = computed(() => this.citation().documentId);
  protected readonly file = rxResource({
    params: () => this.documentId(),
    stream: ({ params }) => this.documentsApi.file(params),
  });
  // value() throws after an error, so check hasValue() first.
  protected readonly blobUrl = objectUrl(() =>
    this.file.hasValue() ? this.file.value() : undefined,
  );
  protected readonly viewerUrl = computed(() => {
    const url = this.blobUrl();
    return url && pdfPageUrl(this.sanitizer, url, `${this.citation().pageNumber}&zoom=${ZOOM}`);
  });

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  // The source link the user came from; it gets the focus back when the panel closes.
  private opener: Element | null = null;

  constructor() {
    // Keyboard and screen reader users land on the source they just opened.
    afterRenderEffect(() => {
      this.citation();
      this.opener = document.activeElement;
      this.title().nativeElement.focus({ preventScroll: true });
    });
  }

  protected close(): void {
    this.closed.emit();
    if (this.opener instanceof HTMLElement) {
      this.opener.focus();
    }
  }

  protected readonly formatPeriod = formatPeriod;
}
