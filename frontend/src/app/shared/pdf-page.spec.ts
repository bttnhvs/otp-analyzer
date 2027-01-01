import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { fakePdfRenderer } from './fake-pdf-renderer';
import { PdfPage } from './pdf-page';
import { PdfRenderer, type OpenedPdf } from './pdf-renderer';

describe('PdfPage', () => {
  let fixture: ComponentFixture<PdfPage>;
  let element: HTMLElement;
  const cancel = vi.fn();
  const close = vi.fn();
  const render = vi.fn<OpenedPdf['render']>(() => ({
    done: Promise.resolve(),
    cancel,
  }));

  beforeEach(() => vi.resetAllMocks());

  async function open(page: number | null, renderer: PdfRenderer) {
    TestBed.configureTestingModule({
      imports: [PdfPage],
      providers: [{ provide: PdfRenderer, useValue: renderer }],
    });
    fixture = TestBed.createComponent(PdfPage);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('url', 'blob:http://localhost/pdf-1');
    fixture.componentRef.setInput('title', 'Q1 2026 report');
    fixture.componentRef.setInput('page', page);
    await fixture.whenStable();
  }

  const position = () => element.querySelector('.toolbar span')!.textContent;
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === name)!;
  const drawnPages = () => render.mock.calls.map(([page]) => page);

  it('draws the requested page and turns pages from there', async () => {
    await open(2, fakePdfRenderer(3, { render, close }));
    expect(position()).toBe('Page 2 of 3');

    button('Next').click();
    await fixture.whenStable();

    expect(position()).toBe('Page 3 of 3');
    expect(button('Next').disabled).toBe(true);
    expect(drawnPages()).toEqual([2, 3]);
    expect(cancel).toHaveBeenCalledTimes(1); // the drawing of page 2
  });

  it('opens at the first page without a page number, and at the last when it is too high', async () => {
    await open(null, fakePdfRenderer(3, { render }));
    expect(position()).toBe('Page 1 of 3');
    expect(button('Previous').disabled).toBe(true);

    fixture.componentRef.setInput('page', 99);
    await fixture.whenStable();

    expect(position()).toBe('Page 3 of 3');
  });

  it('enlarges the page', async () => {
    await open(1, fakePdfRenderer(3, { render }));

    button('Zoom').click();
    await fixture.whenStable();

    expect(button('Zoom').getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('canvas')!.classList).toContain('zoomed');
  });

  it('closes the PDF when the page is left', async () => {
    await open(1, fakePdfRenderer(3, { render, close }));

    fixture.destroy();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('says so when the file or a page cannot be shown', async () => {
    await open(1, { open: () => Promise.reject(new Error('Invalid PDF')) });
    expect(element.querySelector('[role=alert]')!.textContent).toContain('cannot be shown here');

    TestBed.resetTestingModule();
    render.mockImplementation(() => ({ done: Promise.reject(new Error('Broken page')), cancel }));
    await open(1, fakePdfRenderer(3, { render }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('[role=alert]')!.textContent).toContain('page cannot be shown');
    });
  });
});
