import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MetricSeriesDto } from '../../core/api/metrics';
import { Home } from './home';

const URL = '/api/metrics?granularity=quarter';

const roe: MetricSeriesDto = {
  key: 'ROE',
  names: { hu: 'ROE', en: 'Return on equity' },
  unit: '%',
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
  let fixture: ComponentFixture<Home>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Home);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('shows the latest value with its period, change and source page', async () => {
    httpTesting.expectOne(URL).flush([roe]);
    await fixture.whenStable();

    const tile = element.querySelector('.metrics li')!;
    expect(tile.querySelector('.value')!.textContent).toBe('12.8%');
    expect(tile.querySelector('.change')!.textContent).toContain('-8.5 pp');
    expect(tile.querySelector('a')!.textContent).toContain('2026 Q1');
    expect(tile.querySelector('a')!.getAttribute('href')).toBe('/documents/doc-2026?page=2');
  });

  it('points to the documents when there are no figures yet', async () => {
    httpTesting.expectOne(URL).flush([{ ...roe, points: [] }]);
    await fixture.whenStable();

    expect(element.querySelector('.message')!.textContent).toContain('No figures yet');
  });

  it('shows an error with retry when the metrics cannot be loaded', async () => {
    httpTesting.expectOne(URL).flush(null, { status: 504, statusText: 'Gateway Timeout' });
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    fixture.detectChanges();
    httpTesting.expectOne(URL).flush([roe]);
    await fixture.whenStable();

    expect(element.querySelector('.value')).not.toBeNull();
  });
});
