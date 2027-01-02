import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CountryProfitQuarterDto } from '../../core/api/metrics';
import { ResizeObserverStub } from '../../shared/resize-observer-stub';
import { CountryProfit } from './country-profit';

// quarter(2026, 3, { Bulgaria: 59.9 }); no countries = the table could not be read.
function quarter(
  periodYear: number,
  periodQuarter: number,
  values: Record<string, number>,
): CountryProfitQuarterDto {
  const countries = Object.entries(values).map(([name, value]) => ({
    key: name.toUpperCase(),
    name,
    value,
    sourceSnippet: 'row',
  }));
  return {
    periodYear,
    periodQuarter,
    documentId: `doc-${periodYear}-${periodQuarter}`,
    documentTitle: 'Report',
    sourcePage: countries.length > 0 ? 16 : null,
    total: countries.reduce((sum, country) => sum + country.value, 0),
    countries,
  };
}

describe('CountryProfit', () => {
  beforeEach(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
  afterEach(() => vi.unstubAllGlobals());

  let fixture: ComponentFixture<CountryProfit>;
  let element: HTMLElement;

  function render(quarters: CountryProfitQuarterDto[]) {
    TestBed.configureTestingModule({
      imports: [CountryProfit],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(CountryProfit);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('quarters', quarters);
    fixture.detectChanges();
  }

  const table = () =>
    [...element.querySelectorAll('tbody tr:not(.history)')].map((row) =>
      [...row.children].map((cell) => cell.textContent.replace(/\s+/g, ' ').trim()),
    );

  it('lists the newest quarter, largest first and "other" last, with share and changes', () => {
    render([
      quarter(2025, 3, { Slovenia: 30, Bulgaria: 50 }),
      quarter(2026, 2, { Slovenia: 31, Bulgaria: 59 }),
      quarter(2026, 3, { Other: 40, Slovenia: -2, Bulgaria: 62 }),
    ]);

    expect(element.querySelector('h2')!.textContent.trim()).toBe('Profit by country in 2026 Q3');
    expect(table()).toEqual([
      ['Bulgaria', '62 62%', '+3', '+12'],
      ['Slovenia', '-2 -2%', '-33', '-32'],
      ['Other', '40 40%', '–', '–'],
    ]);
    expect(element.querySelector('a')!.getAttribute('href')).toBe('/documents/doc-2026-3?page=16');
  });

  it('opens the history of a country under its row, with a gap for a missing quarter', () => {
    render([quarter(2026, 1, { Bulgaria: 50 }), quarter(2026, 3, { Bulgaria: 62 })]);

    const button = element.querySelector('button')!;
    button.click();
    fixture.detectChanges();

    expect(button.getAttribute('aria-expanded')).toBe('true');
    const labels = [...element.querySelectorAll('.history .x-label')].map((l) => l.textContent);
    expect(labels).toEqual(['2026 Q1', '2026 Q2', '2026 Q3']);
    expect(element.querySelectorAll('.history .dot')).toHaveLength(2);

    button.click();
    fixture.detectChanges();
    expect(element.querySelector('.history')).toBeNull();
  });

  it('says so when the newest report could not be read', () => {
    render([quarter(2026, 2, { Bulgaria: 59 }), quarter(2026, 3, {})]);

    expect(element.querySelector('h2')!.textContent.trim()).toBe('Profit by country in 2026 Q2');
    expect(element.querySelector('[role=status]')!.textContent).toContain('2026 Q3 report');
  });

  it('shows no share of a loss, and nothing at all without figures', () => {
    render([quarter(2026, 3, { Bulgaria: -5 })]);
    expect(element.querySelector('.share')).toBeNull();

    fixture.componentRef.setInput('quarters', [quarter(2026, 3, {})]);
    fixture.detectChanges();
    expect(element.querySelector('section')).toBeNull();
  });
});
