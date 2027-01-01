import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CitationDto } from '../../core/api/conversations';
import { fakePdfRenderer } from '../../shared/fake-pdf-renderer';
import { EMBEDS_PDF, PdfRenderer } from '../../shared/pdf-renderer';
import { SourcePanel } from './source-panel';

const citation: CitationDto = {
  marker: 1,
  documentId: 'doc-1',
  title: 'Q1 2026 report',
  periodYear: 2026,
  periodQuarter: 1,
  pageNumber: 4,
  snippet: 'Net interest margin was 4.1%',
};
const FILE = '/api/documents/doc-1/file';

describe('SourcePanel', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<SourcePanel>;
  let element: HTMLElement;
  let embedsPdf: boolean;

  beforeEach(() => {
    embedsPdf = true;
    // jsdom does not implement object URLs.
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/pdf-1');
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({
      imports: [SourcePanel],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: EMBEDS_PDF, useFactory: () => embedsPdf },
        { provide: PdfRenderer, useValue: fakePdfRenderer(9) },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  function create() {
    fixture = TestBed.createComponent(SourcePanel);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('citation', citation);
    fixture.detectChanges();
  }

  async function flushFile() {
    httpTesting.expectOne(FILE).flush(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    await fixture.whenStable();
  }

  it('shows the cited page with its period and the cited text', async () => {
    create();
    await flushFile();

    expect(element.textContent).toContain('Q1 2026 report');
    expect(element.textContent).toContain('2026 Q1 · page 4');
    expect(element.querySelector('q')!.textContent).toBe('Net interest margin was 4.1%');
    expect(element.querySelector('iframe')!.getAttribute('src')).toBe(
      'blob:http://localhost/pdf-1#page=4&zoom=52',
    );
  });

  it('jumps to another page of the same report without downloading it again', async () => {
    create();
    await flushFile();
    const before = element.querySelector('iframe');

    fixture.componentRef.setInput('citation', { ...citation, pageNumber: 9 });
    await fixture.whenStable();

    httpTesting.expectNone(FILE);
    const after = element.querySelector('iframe')!;
    expect(after.getAttribute('src')).toBe('blob:http://localhost/pdf-1#page=9&zoom=52');
    expect(after).not.toBe(before);
  });

  it('draws the cited page itself where the browser cannot embed a PDF', async () => {
    embedsPdf = false;
    create();
    await flushFile();

    expect(element.querySelector('iframe')).toBeNull();
    expect(element.querySelector('app-pdf-page')!.textContent).toContain('Page 4 of 9');
  });

  it('offers a retry when the PDF cannot be loaded', async () => {
    create();
    httpTesting.expectOne(FILE).flush(new Blob(), { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    fixture.detectChanges();
    await flushFile();

    expect(element.querySelector('iframe')).not.toBeNull();
  });

  it('closes with the button and with Escape', async () => {
    create();
    await flushFile();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    element.querySelector<HTMLButtonElement>('button')!.click();
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(closed).toHaveBeenCalledTimes(2);
  });
});
