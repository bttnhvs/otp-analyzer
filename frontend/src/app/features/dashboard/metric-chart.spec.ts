import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MetricPointDto, MetricSeriesDto } from '../../core/api/metrics';
import { ResizeObserverStub } from '../../shared/resize-observer-stub';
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
    betterWhen: 'higher',
    points,
  };
}

describe('MetricChart', () => {
  beforeEach(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
  afterEach(() => vi.unstubAllGlobals());

  let fixture: ComponentFixture<MetricChart>;

  beforeEach(() => {
    // The source panel under the chart uses HttpClient (corrections) and the router (PDF link).
    TestBed.configureTestingModule({
      imports: [MetricChart],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
  });

  function render(series: MetricSeriesDto, periods = periodRange(series.points, 'quarter')) {
    fixture = TestBed.createComponent(MetricChart);
    fixture.componentRef.setInput('series', series);
    fixture.componentRef.setInput('periods', periods);
    fixture.componentRef.setInput('granularity', 'quarter');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('draws a point per value and breaks the line at a missing quarter', () => {
    // Q2 was not found in its report, Q3 has no report at all.
    const element = render(roe([point(1, 18), point(2, null), point(4, 19.5)]));

    const titles = [...element.querySelectorAll('.mark title')].map((t) => t.textContent);
    // The value that was not found gets a mark on the axis, so it can be filled in.
    expect(titles).toEqual(['2026 Q1: 18%', '2026 Q2: not found in Report', '2026 Q4: 19.5%']);
    expect(element.querySelectorAll('.mark.missing')).toHaveLength(1);
    // Two separate pieces: one "M" for each value, no line drawn across the gap.
    expect(element.querySelector('path')!.getAttribute('d')!.match(/M/g)).toHaveLength(2);
  });

  it('marks a manually edited value', () => {
    const element = render(roe([point(1, 18), point(2, 18.3, true)]));

    const edited = element.querySelectorAll('.mark.edited');
    expect(edited).toHaveLength(1);
    expect(edited[0].textContent).toContain('2026 Q2: 18.3% (manually edited)');
  });

  it('describes the chart for screen readers', () => {
    const element = render(roe([point(1, 18), point(2, 18.3)]));

    expect(element.querySelector('svg')!.getAttribute('aria-label')).toBe(
      'Return on equity (ROE): 2 values, latest 2026 Q2: 18.3%',
    );
  });

  it('opens the source of a point by click or keyboard, and closes it again', () => {
    const element = render(roe([point(1, 18), point(2, 18.3)]));
    const [q1, q2] = [...element.querySelectorAll('.mark')];

    q1.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(element.querySelector('app-metric-source')!.textContent).toContain('ROE 18%');
    expect(q1.getAttribute('aria-pressed')).toBe('true');

    q2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(element.querySelector('app-metric-source')!.textContent).toContain('ROE 18.3%');

    q2.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(element.querySelector('app-metric-source')).toBeNull();
  });

  it('puts the focus back on the mark when the source is closed', () => {
    const element = render(roe([point(1, 18), point(2, 18.3)]));
    document.body.append(element); // only attached elements can have the focus
    const mark = element.querySelectorAll<SVGGElement>('.mark')[1];
    mark.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('[aria-label="Close source"]')!.click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(mark);
  });

  it('still shows the marks when no report had a value, so they can be filled in', () => {
    const element = render(roe([point(1, null)]));

    expect(element.textContent).toContain('No value found in the reports yet.');
    expect(element.querySelectorAll('.mark.missing')).toHaveLength(1);
  });

  it('says so when there is no report for the metric', () => {
    const element = render(roe([]), periodRange([point(1, 18)], 'quarter'));

    expect(element.querySelector('svg')).toBeNull();
    expect(element.textContent).toContain('No reports for this metric yet.');
  });
});
