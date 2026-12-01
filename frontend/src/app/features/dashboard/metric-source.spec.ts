import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../core/auth/auth-store';
import type { MetricPointDto } from '../../core/api/metrics';
import { MetricSource } from './metric-source';

const roe: MetricPointDto = {
  id: 'metric-1',
  periodYear: 2026,
  periodQuarter: 1,
  value: 1.83,
  manuallyEdited: false,
  documentId: 'doc-1',
  documentTitle: 'Q1 2026 report',
  sourcePage: 4,
  sourceSnippet: 'ROE (adjusted) 18.3%',
};

describe('MetricSource', () => {
  let fixture: ComponentFixture<MetricSource>;
  let httpTesting: HttpTestingController;
  let saved: MetricPointDto[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MetricSource],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  function render(point: MetricPointDto): HTMLElement {
    fixture = TestBed.createComponent(MetricSource);
    fixture.componentRef.setInput('point', point);
    fixture.componentRef.setInput('periodLabel', '2026 Q1');
    fixture.componentRef.setInput('unit', '%');
    saved = [];
    fixture.componentInstance.saved.subscribe((updated) => saved.push(updated));
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function buttonNamed(element: HTMLElement, text: string): HTMLButtonElement {
    return [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
  }

  function enterValue(element: HTMLElement, value: string): void {
    const input: HTMLInputElement = element.querySelector('input[type="number"]')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('shows the value with its document, page and quote', () => {
    const element = render(roe);

    expect(element.querySelector('h3')!.textContent).toContain('2026 Q1: 1.83%');
    const link = element.querySelector('a')!;
    expect(link.textContent!.replace(/\s+/g, ' ').trim()).toBe('Q1 2026 report · page 4');
    expect(link.getAttribute('href')).toBe('/documents/doc-1?page=4');
    expect(element.querySelector('q')!.textContent).toBe('ROE (adjusted) 18.3%');
  });

  it('saves a corrected value and reports it', () => {
    const element = render(roe);

    buttonNamed(element, 'Correct value').click();
    fixture.detectChanges();
    enterValue(element, '18.3');

    const request = httpTesting.expectOne('/api/metrics/metric-1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ value: 18.3 });
    const updated = { ...roe, value: 18.3, manuallyEdited: true };
    request.flush(updated);
    fixture.detectChanges();

    expect(saved).toEqual([updated]);
    expect(element.querySelector('form')).toBeNull();
  });

  it('shows the error and keeps the form open when saving fails', () => {
    const element = render(roe);

    buttonNamed(element, 'Correct value').click();
    fixture.detectChanges();
    enterValue(element, '18.12345');
    httpTesting
      .expectOne('/api/metrics/metric-1')
      .flush(
        { message: ['value must have at most 4 decimal places'] },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')!.textContent).toContain(
      'value must have at most 4 decimal places',
    );
    expect(element.querySelector('form')).not.toBeNull();
    expect(saved).toEqual([]);
  });

  it('moves the focus into the form, and back to the button on cancel', async () => {
    const element = render(roe);
    document.body.append(element); // only attached elements can have the focus

    buttonNamed(element, 'Correct value').click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(element.querySelector('input'));

    buttonNamed(element, 'Cancel').click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttonNamed(element, 'Correct value'));
  });

  it('offers to fill in a value that was not found', () => {
    const element = render({ ...roe, value: null, sourcePage: null, sourceSnippet: null });

    expect(element.querySelector('h3')!.textContent).toContain('2026 Q1: not found');
    expect(element.textContent).toContain('The value was not found in this document.');
    expect(buttonNamed(element, 'Fill in value')).toBeDefined();
  });

  it('marks a corrected value and explains the quote', () => {
    const element = render({ ...roe, value: 18.3, manuallyEdited: true });

    expect(element.querySelector('.badge')!.textContent).toBe('Manually edited');
    expect(element.textContent).toContain('the value was corrected by hand');
  });

  it('does not offer a correction to the demo account', () => {
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token',
      user: { id: 'demo', email: 'demo@example.com', isDemo: true },
    });
    const element = render(roe);

    expect(buttonNamed(element, 'Correct value')).toBeUndefined();
    expect(element.textContent).toContain(
      'Correcting values is not available in the demo account.',
    );
    TestBed.inject(AuthStore).logout(); // the session is kept in localStorage
  });
});
