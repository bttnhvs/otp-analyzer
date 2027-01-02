import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MetricSeriesDto, ValuationPointDto } from '../../core/api/metrics';
import { ResizeObserverStub } from '../../shared/resize-observer-stub';
import { DashboardPage } from './dashboard-page';

function series(key: string, values: [number, number | null][]): MetricSeriesDto {
  return {
    key,
    names: { hu: key, en: key },
    unit: '%',
    betterWhen: 'higher',
    points: values.map(([periodQuarter, value]) => ({
      id: `${key}-${periodQuarter}`,
      periodYear: 2026,
      periodQuarter,
      value,
      manuallyEdited: false,
      documentId: 'doc-1',
      documentTitle: 'Report',
      sourcePage: 1,
      sourceSnippet: 'snippet',
    })),
  };
}

describe('DashboardPage', () => {
  beforeEach(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
  afterEach(() => vi.unstubAllGlobals());

  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  async function render(response: MetricSeriesDto[], valuation: ValuationPointDto[] = []) {
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    const request = httpTesting.expectOne((req) => req.url === '/api/metrics');
    expect(request.request.params.get('granularity')).toBe('quarter');
    request.flush(response);
    httpTesting.expectOne('/api/metrics/valuation').flush(valuation);
    httpTesting.expectOne('/api/metrics/countries').flush([]);
    fixture.detectChanges();
    // The rules are loaded once the metrics are there.
    (await vi.waitFor(() => httpTesting.expectOne('/api/rules'))).flush([]);
    // The chat store, used by the "Why?" buttons, loads the conversation list.
    httpTesting.match('/api/conversations').forEach((req) => req.flush([]));
    await fixture.whenStable();
    return fixture;
  }

  it('shows a chart per metric on one shared time axis', async () => {
    const fixture = await render([series('ROE', [[1, 18]]), series('NIM', [[3, 4.1]])]);
    const charts: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('app-metric-chart')];

    expect(charts.map((chart) => chart.querySelector('h2')!.textContent)).toEqual(['ROE', 'NIM']);
    // Both charts span Q1…Q3, although each metric has one quarter only.
    const xLabels = (chart: HTMLElement) =>
      [...chart.querySelectorAll('.x-label')].map((label) => label.textContent);
    expect(xLabels(charts[0])).toEqual(['2026 Q1', '2026 Q2', '2026 Q3']);
    expect(xLabels(charts[1])).toEqual(xLabels(charts[0]));
  });

  it('loads the annual values when switched', async () => {
    const fixture = await render([series('ROE', [[1, 18]])]);

    const annual: HTMLButtonElement = fixture.nativeElement.querySelectorAll('.switch button')[1];
    annual.click();
    fixture.detectChanges();

    const request = httpTesting.expectOne((req) => req.url === '/api/metrics');
    expect(request.request.params.get('granularity')).toBe('year');
    expect(annual.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the valuation with the quarterly values only', async () => {
    const fixture = await render(
      [series('ROE', [[1, 18]])],
      [
        {
          periodYear: 2026,
          periodQuarter: 1,
          closingPrice: null,
          bookValuePerShare: null,
          epsLastFourQuarters: null,
          priceToBook: 1.54,
          priceToEarnings: null,
        },
      ],
    );
    expect(fixture.nativeElement.querySelector('app-valuation h2').textContent).toBe('Valuation');

    fixture.nativeElement.querySelectorAll('.switch button')[1].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-valuation')).toBeNull();
  });

  it('checks the rules at the price typed in the calculator', async () => {
    const fixture = await render(
      [series('ROE', [[1, 18]])],
      [
        {
          periodYear: 2026,
          periodQuarter: 1,
          closingPrice: null,
          bookValuePerShare: null,
          epsLastFourQuarters: null,
          priceToBook: 1.54,
          priceToEarnings: null,
        },
      ],
    );

    const input: HTMLInputElement = fixture.nativeElement.querySelector('#share-price');
    input.value = '45000';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    await vi.waitFor(() => httpTesting.expectOne('/api/rules?price=45000'));
  });

  it('shows an empty state before any report is processed', async () => {
    const fixture = await render([series('ROE', [])]);

    expect(fixture.nativeElement.querySelector('app-metric-chart')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No metrics yet.');
  });

  it('offers a retry when loading fails', async () => {
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    httpTesting
      .expectOne((req) => req.url === '/api/metrics')
      .flush('', { status: 500, statusText: 'Server Error' });
    httpTesting.expectOne('/api/metrics/valuation').flush([]);
    httpTesting.expectOne('/api/metrics/countries').flush([]);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Could not load the metrics.',
    );
  });
});
