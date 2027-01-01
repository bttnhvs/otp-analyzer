import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RuleDto } from '../../core/api/rules';
import { AuthStore } from '../../core/auth/auth-store';
import { Rules } from './rules';

const P_B: RuleDto = {
  id: 'rule-1',
  subject: 'PRICE_TO_BOOK',
  names: { hu: 'P/B', en: 'Price / book (P/B)' },
  unit: null,
  condition: 'BELOW',
  threshold: 2,
  met: true,
  current: {
    value: 1.82,
    periodYear: 2026,
    periodQuarter: 3,
    price: 42700,
    documentId: 'doc-1',
    sourcePage: 2,
  },
};
const CET1: RuleDto = {
  id: 'rule-2',
  subject: 'CET1',
  names: { hu: 'CET1', en: 'CET1 ratio' },
  unit: '%',
  condition: 'BELOW',
  threshold: 16,
  met: null,
  current: null,
};

describe('Rules', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<Rules>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Rules],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  async function render(rules: RuleDto[], isDemo = false) {
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token',
      user: { id: 'u1', email: 'anna@example.com', isDemo },
    });
    fixture = TestBed.createComponent(Rules);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('metrics', [
      { key: 'CET1', names: { hu: 'CET1', en: 'CET1 ratio' }, unit: '%', points: [] },
    ]);
    await answer('/api/rules', rules);
  }

  // Waits for the request, which can come after the typing pause, and answers it.
  async function answer(url: string, rules: RuleDto[]) {
    fixture.detectChanges();
    const request = await vi.waitFor(() => httpTesting.expectOne(url));
    request.flush(rules);
    await fixture.whenStable();
  }

  const text = (selector: string) =>
    [...element.querySelectorAll(selector)].map((e) => e.textContent.replace(/\s+/g, ' ').trim());

  function submit(threshold: string) {
    const input = element.querySelector('input')!;
    input.value = threshold;
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  afterEach(() => localStorage.clear());

  it('shows the result, the value, the price used and the source of each rule', async () => {
    await render([P_B, CET1]);

    expect(text('.summary')).toEqual(['1 of 2 met']);
    expect(text('.status')).toEqual(['Met', 'No data']);
    expect(text('.condition')).toEqual(['Price / book (P/B) below 2', 'CET1 ratio below 16%']);
    expect(text('.details')).toEqual([
      'Now 1.82 at the 2026 Q3 closing price (42,700 HUF) · 2026 Q3 · page 2',
      'No figure to compare with yet.',
    ]);
    expect(element.querySelector('.details a')!.getAttribute('href')).toBe(
      '/documents/doc-1?page=2',
    );
  });

  it('checks the rules again at the typed price and keeps the list while loading', async () => {
    await render([P_B]);

    fixture.componentRef.setInput('price', 50000);
    fixture.detectChanges();
    expect(text('.status')).toEqual(['Met']);
    await answer('/api/rules?price=50000', [
      { ...P_B, met: false, current: { ...P_B.current!, value: 2.13, price: 50000 } },
    ]);

    expect(text('.status')).toEqual(['Not met']);
    expect(text('.details')[0]).toContain('Now 2.13 at your price (50,000 HUF)');
  });

  it('adds a rule and loads the list again', async () => {
    await render([]);
    expect(text('.summary')).toEqual(['No rules yet.']);

    submit('2');
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/rules' });
    expect(request.request.body).toEqual({
      subject: 'PRICE_TO_BOOK',
      condition: 'BELOW',
      threshold: 2,
    });
    request.flush({});
    await answer('/api/rules', [P_B]);

    expect(text('.condition')).toHaveLength(1);
    expect(element.querySelector('input')!.value).toBe('');
  });

  it.each(['', '1.125'])('asks for a valid value before sending: "%s"', async (threshold) => {
    await render([]);

    submit(threshold);

    expect(text('.error')).toEqual(['Enter a number with at most two decimals.']);
    httpTesting.expectNone({ method: 'POST' });
  });

  it('shows the message of the backend when there are too many rules', async () => {
    await render([P_B]);

    submit('2');
    httpTesting
      .expectOne({ method: 'POST' })
      .flush(
        { message: 'You can have at most 20 rules.' },
        { status: 409, statusText: 'Conflict' },
      );
    await fixture.whenStable();

    expect(text('[role=alert]')).toEqual(['You can have at most 20 rules.']);
  });

  it('deletes a rule', async () => {
    await render([P_B]);

    const button = element.querySelector<HTMLButtonElement>('li button')!;
    expect(button.getAttribute('aria-label')).toBe('Delete rule: Price / book (P/B) below 2');
    button.click();
    httpTesting.expectOne({ method: 'DELETE', url: '/api/rules/rule-1' }).flush(null);
    await answer('/api/rules', []);

    expect(element.querySelector('li')).toBeNull();
  });

  it('is read-only in the demo account', async () => {
    await render([P_B], true);

    expect(text('.condition')).toHaveLength(1);
    expect(element.querySelector('form')).toBeNull();
    expect(element.querySelector('li button')).toBeNull();
  });
});
