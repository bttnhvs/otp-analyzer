import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MetricSeriesDto } from '../../core/api/metrics';
import { ResizeObserverStub } from '../../shared/resize-observer-stub';
import { Home } from './home';

const URL = '/api/metrics?granularity=quarter';

const roe: MetricSeriesDto = {
  key: 'ROE',
  names: { hu: 'ROE', en: 'Return on equity' },
  unit: '%',
  betterWhen: 'higher',
  points: [2025, 2026].map((periodYear) => ({
    id: `${periodYear}`,
    periodYear,
    periodQuarter: periodYear === 2025 ? 4 : 1,
    value: periodYear === 2025 ? 21.3 : 12.8,
    manuallyEdited: false,
    documentId: `doc-${periodYear}`,
    documentTitle: 'Report',
    sourcePage: 2,
    sourceSnippet: null,
  })),
};

describe('Home', () => {
  let httpTesting: HttpTestingController;
  let rulesRequest: TestRequest;
  let fixture: ComponentFixture<Home>;
  let element: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Home);
    element = fixture.nativeElement;
    fixture.detectChanges();
    // The question box uses the chat store, and creating that loads the conversation list.
    httpTesting.expectOne('/api/conversations').flush([]);
    rulesRequest = httpTesting.expectOne('/api/rules');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shows the latest value with its period, change and source page', async () => {
    rulesRequest.flush([]);
    httpTesting.expectOne(URL).flush([roe]);
    await fixture.whenStable();

    const featured = element.querySelector('.featured')!;
    expect(featured.querySelector('.value')!.textContent).toBe('12.8%');
    expect(featured.querySelector('.details')!.textContent).toContain('-8.5 pp');
    const source = featured.querySelector('.details a')!;
    expect(source.textContent).toContain('2026 Q1');
    expect(source.getAttribute('href')).toBe('/documents/doc-2026?page=2');
    expect(featured.querySelector('svg')!.getAttribute('aria-label')).toContain('2025 Q4: 21.3%');
  });

  it('shows the metric of the selected tile in the large chart', async () => {
    const margin = { ...roe, key: 'NIM', names: { hu: 'NIM', en: 'Net interest margin' } };
    rulesRequest.flush([]);
    httpTesting.expectOne(URL).flush([margin, roe]);
    await fixture.whenStable();
    const title = () => element.querySelector('.featured h2')!.textContent;
    expect(title()).toBe('Return on equity');

    const button = element.querySelector<HTMLButtonElement>('li button')!;
    button.click();
    await fixture.whenStable();

    expect(title()).toBe('Net interest margin');
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('counts the figures that got better and worse since the previous quarter', async () => {
    const costs = { ...roe, key: 'COST_INCOME', betterWhen: 'lower' as const };
    const price = { ...roe, key: 'CLOSING_PRICE', betterWhen: null };
    rulesRequest.flush([]);
    httpTesting.expectOne(URL).flush([roe, costs, price]);
    await fixture.whenStable();

    expect(element.querySelector('.changes')!.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'What changed in 2026 Q1: 1 better and 1 worse than in 2025 Q4',
    );
  });

  it('counts the rules that are met, and shows nothing without rules', async () => {
    httpTesting.expectOne(URL).flush([roe]);
    expect(element.querySelector('.rules')).toBeNull();

    rulesRequest.flush([{ met: true }, { met: false }, { met: null }]);
    await fixture.whenStable();

    expect(element.querySelector('.rules')!.textContent).toContain('My rules: 1 of 3 met');
  });

  it('points to the documents when there are no figures yet', async () => {
    rulesRequest.flush([]);
    httpTesting.expectOne(URL).flush([{ ...roe, points: [] }]);
    await fixture.whenStable();

    expect(element.querySelector('.message')!.textContent).toContain('No figures yet');
  });

  it('shows an error with retry when the metrics cannot be loaded', async () => {
    rulesRequest.flush([]);
    httpTesting.expectOne(URL).flush(null, { status: 504, statusText: 'Gateway Timeout' });
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    fixture.detectChanges();
    httpTesting.expectOne(URL).flush([roe]);
    await fixture.whenStable();

    expect(element.querySelector('.value')).not.toBeNull();
  });
});
