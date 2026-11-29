import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

// Mirror MetricSeries and MetricPoint in backend/src/metrics/metric-series.ts.
export type Granularity = 'quarter' | 'year';

export type MetricUnit = 'HUF bn' | '%';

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
  points: MetricPointDto[]; // oldest period first, one per period
}

@Injectable({ providedIn: 'root' })
export class MetricsApi {
  private readonly http = inject(HttpClient);

  // All metrics for one granularity; the dashboard shows every metric.
  list(granularity: Granularity): Observable<MetricSeriesDto[]> {
    return this.http.get<MetricSeriesDto[]>('/api/metrics', { params: { granularity } });
  }

  // Manual correction; the value is in the metric's unit. Returns the updated point.
  update(id: string, value: number): Observable<MetricPointDto> {
    return this.http.patch<MetricPointDto>(`/api/metrics/${id}`, { value });
  }
}
