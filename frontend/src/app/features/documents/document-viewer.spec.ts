import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DocumentDto } from '../../core/api/documents';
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

  beforeEach(() => {
    // jsdom does not implement object URLs.
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/pdf-1');
    URL.revokeObjectURL = vi.fn();

    TestBed.configureTestingModule({
      imports: [DocumentViewer],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DocumentViewer);
    element = fixture.nativeElement;
  });

  async function open(page?: string) {
    fixture.componentRef.setInput('id', 'doc-1');
    fixture.componentRef.setInput('page', page);
    fixture.detectChanges();
    httpTesting.expectOne('/api/documents/doc-1').flush(report);
    const fileRequest = httpTesting.expectOne('/api/documents/doc-1/file');
    expect(fileRequest.request.responseType).toBe('blob');
    fileRequest.flush(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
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
    fixture.componentRef.setInput('id', 'missing');
    fixture.detectChanges();
    httpTesting
      .expectOne('/api/documents/missing')
      .flush({ message: 'Document not found' }, { status: 404, statusText: 'Not Found' });
    httpTesting
      .expectOne('/api/documents/missing/file')
      .flush(new Blob(), { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')!.textContent).toContain('does not exist');
    expect(element.querySelector('iframe')).toBeNull();
  });
});
