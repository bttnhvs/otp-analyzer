import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// Mirror MetricSeries and MetricPoint in backend/src/metrics/metric-series.ts.
export type Granularity = 'quarter' | 'year';

export type MetricUnit = 'HUF bn' | 'HUF' | '%';

export interface MetricPointDto {
  id: string;
  periodYear: number;
  periodQuarter: number | null;
  value: number | null; // null = not found in the report
  manuallyEdited: boolean;
  documentId: string;
  documentTitle: string;
  sourcePage: number | null;
  sourceSnippet: string | null;
}

export interface MetricSeriesDto {
  key: string;
  names: { hu: string; en: string };
  unit: MetricUnit;
  betterWhen: 'higher' | 'lower' | null; // the favourable direction; null = not judged (share price)
  points: MetricPointDto[]; // oldest period first, one per period
}

// Mirrors ValuationPoint in backend/src/metrics/valuation.ts: the valuation at the end of one quarter.
export interface ValuationPointDto {
  periodYear: number;
  periodQuarter: number;
  closingPrice: MetricPointDto | null;
  bookValuePerShare: MetricPointDto | null;
  epsLastFourQuarters: number | null; // null when one of the four quarters is missing
  priceToBook: number | null;
  priceToEarnings: number | null;
}

@Injectable({ providedIn: 'root' })
export class MetricsApi {
  private readonly http = inject(HttpClient);

  // All metrics for one granularity; the dashboard shows every metric.
  list(granularity: Granularity): Observable<MetricSeriesDto[]> {
    return this.http.get<MetricSeriesDto[]>('/api/metrics', { params: { granularity } });
  }

  // P/B and P/E by quarter, oldest first.
  valuation(): Observable<ValuationPointDto[]> {
    return this.http.get<ValuationPointDto[]>('/api/metrics/valuation');
  }

  // Manual correction; the value is in the metric's unit. Returns the updated point.
  update(id: string, value: number): Observable<MetricPointDto> {
    return this.http.patch<MetricPointDto>(`/api/metrics/${id}`, { value });
  }
}
