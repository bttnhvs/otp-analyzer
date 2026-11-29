import { TestBed } from '@angular/core/testing';
import type { MetricPointDto, MetricSeriesDto } from '../../core/api/metrics';
import { periodRange } from './chart-geometry';
import { MetricChart } from './metric-chart';

function point(
  periodQuarter: number,
  value: number | null,
  manuallyEdited = false,
): MetricPointDto {
  return {
    id: `q${periodQuarter}`,
    periodYear: 2026,
    periodQuarter,
    value,
    manuallyEdited,
    documentId: 'doc-1',
    documentTitle: 'Report',
    sourcePage: value === null ? null : 3,
    sourceSnippet: value === null ? null : `ROE ${value}%`,
  };
}

function roe(points: MetricPointDto[]): MetricSeriesDto {
  return {
    key: 'ROE',
    names: { hu: 'ROE', en: 'Return on equity (ROE)' },
    unit: '%',
    points,
  };
}

describe('MetricChart', () => {
  function render(series: MetricSeriesDto, periods = periodRange(series.points, 'quarter')) {
    const fixture = TestBed.createComponent(MetricChart);
    fixture.componentRef.setInput('series', series);
    fixture.componentRef.setInput('periods', periods);
    fixture.componentRef.setInput('granularity', 'quarter');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('draws a point per value and breaks the line at a missing quarter', () => {
    // Q2 was not found in its report, Q3 has no report at all.
    const element = render(roe([point(1, 18), point(2, null), point(4, 19.5)]));

    const titles = [...element.querySelectorAll('circle title')].map((t) => t.textContent);
    expect(titles).toEqual(['2026 Q1: 18%', '2026 Q4: 19.5%']);
    // Two separate pieces: one "M" for each value, no line drawn across the gap.
    expect(element.querySelector('path')!.getAttribute('d')!.match(/M/g)).toHaveLength(2);
  });

  it('marks a manually edited value', () => {
    const element = render(roe([point(1, 18), point(2, 18.3, true)]));

    const edited = element.querySelectorAll('circle.edited');
    expect(edited).toHaveLength(1);
    expect(edited[0].textContent).toContain('2026 Q2: 18.3% (manually edited)');
  });

  it('describes the chart for screen readers', () => {
    const element = render(roe([point(1, 18), point(2, 18.3)]));

    expect(element.querySelector('svg')!.getAttribute('aria-label')).toBe(
      'Return on equity (ROE): 2 values, latest 2026 Q2: 18.3%',
    );
  });

  it('says so when no report had a value', () => {
    const element = render(roe([point(1, null)]));

    expect(element.querySelector('svg')).toBeNull();
    expect(element.textContent).toContain('No values found in the reports yet.');
  });
});
