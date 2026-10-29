import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { DocumentDto } from '../../core/api/documents';
import { UploadDialog } from './upload-dialog';

describe('UploadDialog', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<UploadDialog>;
  let element: HTMLElement;

  beforeEach(async () => {
    // jsdom does not implement the modal dialog API.
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();

    TestBed.configureTestingModule({
      imports: [UploadDialog],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UploadDialog);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  function chooseFile(name: string) {
    const input = element.querySelector<HTMLInputElement>('#upload-file')!;
    const file = new File(['%PDF-1.7'], name, { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
  }

  function type(selector: string, value: string) {
    const input = element.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function selectOption(selector: string, index: number) {
    const select = element.querySelector<HTMLSelectElement>(selector)!;
    select.selectedIndex = index;
    select.dispatchEvent(new Event('change'));
  }

  function submit() {
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('shows errors and sends nothing for an empty form', () => {
    submit();

    expect(element.textContent).toContain('Choose a file.');
    expect(element.textContent).toContain('Enter a title');
    httpTesting.expectNone('/api/documents');
  });

  it('rejects a file that is not a PDF', () => {
    chooseFile('notes.txt');
    fixture.detectChanges();

    expect(element.textContent).toContain('Only PDF files are accepted.');
  });

  it('requires the quarter for a quarterly report', () => {
    chooseFile('report.pdf');
    type('#upload-title-input', 'Q1 report');
    submit();

    expect(element.textContent).toContain('A quarterly report needs its quarter.');
    httpTesting.expectNone('/api/documents');
  });

  it('uploads the form as multipart, shows progress and reports the new document', () => {
    const uploaded = vi.fn();
    fixture.componentInstance.uploaded.subscribe(uploaded);

    chooseFile('report.pdf');
    type('#upload-title-input', 'Q1 report');
    selectOption('#upload-quarter', 1); // Q1
    submit();

    const request = httpTesting.expectOne('/api/documents');
    const body = request.request.body as FormData;
    expect(body.get('title')).toBe('Q1 report');
    expect(body.get('type')).toBe('QUARTERLY_REPORT');
    expect(body.get('periodQuarter')).toBe('1');
    expect((body.get('file') as File).name).toBe('report.pdf');

    request.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    fixture.detectChanges();
    expect(element.querySelector('progress')?.value).toBe(50);

    const created = { id: 'doc-1' } as DocumentDto;
    request.flush(created);
    expect(uploaded).toHaveBeenCalledWith(created);
  });

  it('shows the server message when the daily limit is reached', () => {
    chooseFile('report.pdf');
    type('#upload-title-input', 'Annual report');
    selectOption('#upload-type', 1); // Annual report: no quarter needed
    submit();

    httpTesting
      .expectOne('/api/documents')
      .flush(
        { message: 'Daily limit reached (10 per 24 hours). Please try again later.' },
        { status: 429, statusText: 'Too Many Requests' },
      );
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Daily limit reached');
  });
});
