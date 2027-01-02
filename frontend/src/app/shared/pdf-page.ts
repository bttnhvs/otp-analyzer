import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { PdfRenderer } from './pdf-renderer';
import { t } from '../core/i18n/language';

// One page of a PDF, drawn by the app, with buttons to turn the page and zoom.
// Used where the browser cannot show a PDF inside a page (see EMBEDS_PDF).
@Component({
  selector: 'app-pdf-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-page.html',
  styleUrl: './pdf-page.scss',
})
export class PdfPage {
  protected readonly t = t;

  private readonly renderer = inject(PdfRenderer);

  readonly url = input.required<string>(); // from objectUrl()
  readonly page = input<number | null>(null); // the page to open at; null = the first
  readonly title = input.required<string>();

  protected readonly pdf = resource({
    params: () => this.url(),
    loader: async ({ params, abortSignal }) => {
      const pdf = await this.renderer.open(params);
      if (abortSignal.aborted) {
        pdf.close(); // the user left while it was opening
      }
      return pdf;
    },
  });
  private readonly opened = computed(() => (this.pdf.hasValue() ? this.pdf.value() : undefined));
  protected readonly pageCount = computed(() => this.opened()?.pageCount ?? 0);

  // Starts again from the input when that changes; the buttons move it from there.
  private readonly wanted = linkedSignal(() => this.page() ?? 1);
  protected readonly current = computed(() =>
    Math.min(Math.max(this.wanted(), 1), this.pageCount()),
  );

  protected readonly zoomed = signal(false);
  protected readonly drawing = signal(true);
  protected readonly failed = signal(false);

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    effect((onCleanup) => {
      const pdf = this.opened();
      onCleanup(() => pdf?.close());
    });

    // Draws the current page. A faster click on "Next" cancels the page that is still being drawn.
    effect((onCleanup) => {
      const pdf = this.opened();
      const canvas = this.canvas()?.nativeElement;
      if (!pdf || !canvas) {
        return;
      }
      let replaced = false;
      this.drawing.set(true);
      this.failed.set(false);
      const rendering = pdf.render(this.current(), canvas);
      onCleanup(() => {
        replaced = true;
        rendering.cancel();
      });
      rendering.done.then(
        () => !replaced && this.drawing.set(false),
        () => {
          if (!replaced) {
            this.drawing.set(false);
            this.failed.set(true);
          }
        },
      );
    });
  }

  protected turn(pages: 1 | -1): void {
    this.wanted.set(this.current() + pages);
  }
}
