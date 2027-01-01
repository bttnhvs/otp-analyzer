import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthStore } from '../../core/auth/auth-store';
import type { DocumentDto } from '../../core/api/documents';
import { fakePdfRenderer } from '../../shared/fake-pdf-renderer';
import { EMBEDS_PDF, PdfRenderer } from '../../shared/pdf-renderer';
import { DocumentViewer } from './document-viewer';

const report: DocumentDto = {
  id: 'doc-1',
  title: 'Q1 2026 report',
  type: 'QUARTERLY_REPORT',
  periodYear: 2026,
  periodQuarter: 1,
  language: 'en',
  fileName: 'report.pdf',
  pageCount: null,
  status: 'UPLOADED',
  errorMessage: null,
  createdAt: '2026-10-29T12:00:00.000Z',
};

describe('DocumentViewer', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<DocumentViewer>;
  let element: HTMLElement;
  let embedsPdf: boolean;

  beforeEach(() => {
    embedsPdf = true;
    // jsdom does not implement object URLs.
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/pdf-1');
    URL.revokeObjectURL = vi.fn();

    TestBed.configureTestingModule({
      imports: [DocumentViewer],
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
    fixture = TestBed.createComponent(DocumentViewer);
    element = fixture.nativeElement;
  }

  // The viewer uses the documents store (to refresh the list after a delete), and creating
  // the store loads the list once.
  function flushListRequest() {
    httpTesting.expectOne('/api/documents').flush([]);
  }

  async function open(page?: string) {
    create();
    fixture.componentRef.setInput('id', 'doc-1');
    fixture.componentRef.setInput('page', page);
    fixture.detectChanges();
    httpTesting.expectOne('/api/documents/doc-1').flush(report);
    const fileRequest = httpTesting.expectOne('/api/documents/doc-1/file');
    expect(fileRequest.request.responseType).toBe('blob');
    fileRequest.flush(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    flushListRequest();
    await fixture.whenStable();
  }

  it('shows the PDF from an object URL at the requested page', async () => {
    await open('5');

    expect(element.querySelector('h1')!.textContent).toContain('Q1 2026 report');
    expect(element.textContent).toContain('2026 Q1');
    expect(element.querySelector('iframe')!.getAttribute('src')).toBe(
      'blob:http://localhost/pdf-1#page=5',
    );
  });

  it('draws the requested page itself where the browser cannot embed a PDF', async () => {
    embedsPdf = false;
    await open('5');

    expect(element.querySelector('iframe')).toBeNull();
    expect(element.querySelector('app-pdf-page')!.textContent).toContain('Page 5 of 9');
  });

  it('ignores an invalid page number', async () => {
    await open('abc');

    expect(element.querySelector('iframe')!.getAttribute('src')).toBe(
      'blob:http://localhost/pdf-1',
    );
  });

  it('revokes the object URL when the viewer is destroyed', async () => {
    await open();

    fixture.destroy();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/pdf-1');
  });

  it('says so when the document does not exist', async () => {
    create();
    fixture.componentRef.setInput('id', 'missing');
    fixture.detectChanges();
    httpTesting
      .expectOne('/api/documents/missing')
      .flush({ message: 'Document not found' }, { status: 404, statusText: 'Not Found' });
    httpTesting
      .expectOne('/api/documents/missing/file')
      .flush(new Blob(), { status: 404, statusText: 'Not Found' });
    flushListRequest();
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')!.textContent).toContain('does not exist');
    expect(element.querySelector('iframe')).toBeNull();
  });

  it('offers a retry when loading fails, and loads the document again', async () => {
    create();
    fixture.componentRef.setInput('id', 'doc-1');
    fixture.detectChanges();
    httpTesting
      .expectOne('/api/documents/doc-1')
      .flush('', { status: 500, statusText: 'Server Error' });
    httpTesting
      .expectOne('/api/documents/doc-1/file')
      .flush(new Blob(), { status: 500, statusText: 'Server Error' });
    flushListRequest();
    await fixture.whenStable();

    const alert = element.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('Could not load the document.');
    alert.querySelector('button')!.click();
    fixture.detectChanges();

    httpTesting.expectOne('/api/documents/doc-1').flush(report);
    httpTesting
      .expectOne('/api/documents/doc-1/file')
      .flush(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    await fixture.whenStable();
    expect(element.querySelector('iframe')).not.toBeNull();
  });

  describe('deleting', () => {
    function clickDelete() {
      element.querySelector<HTMLButtonElement>('button.danger')!.click();
      fixture.detectChanges();
    }

    it('does nothing when the user cancels', async () => {
      await open();
      vi.spyOn(window, 'confirm').mockReturnValue(false);

      clickDelete();

      httpTesting.expectNone({ method: 'DELETE' });
    });

    it('deletes after confirmation and goes back to the list', async () => {
      await open();
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      clickDelete();
      const request = httpTesting.expectOne('/api/documents/doc-1');
      expect(request.request.method).toBe('DELETE');
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(navigate).toHaveBeenCalledWith(['/documents']);
      // The list store refreshes itself after the delete (the resource starts the request on the next tick).
      TestBed.tick();
      flushListRequest();
    });

    it('shows an error and stays when the delete fails', async () => {
      await open();
      vi.spyOn(window, 'confirm').mockReturnValue(true);

      clickDelete();
      httpTesting
        .expectOne('/api/documents/doc-1')
        .flush(null, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();

      expect(element.querySelector('[role="alert"]')!.textContent).toContain('Could not delete');
      expect(element.querySelector<HTMLButtonElement>('button.danger')!.disabled).toBe(false);
    });
  });

  it('hides the delete button for the demo account', async () => {
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token',
      user: { id: 'demo', email: 'demo@example.com', isDemo: true },
    });
    await open();

    const buttons = [...element.querySelectorAll('button')];
    expect(buttons.some((b) => b.textContent!.includes('Delete'))).toBe(false);
    TestBed.inject(AuthStore).logout(); // the session is kept in localStorage
  });
});
