import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MetricPointDto, ValuationPointDto } from '../../core/api/metrics';
import { ResizeObserverStub } from '../../shared/resize-observer-stub';
import { Valuation } from './valuation';

function figure(value: number): MetricPointDto {
  return {
    id: `m-${value}`,
    periodYear: 2026,
    periodQuarter: 1,
    value,
    manuallyEdited: false,
    documentId: 'doc-1',
    documentTitle: 'Report',
    sourcePage: 2,
    sourceSnippet: null,
  };
}

const Q4: ValuationPointDto = {
  periodYear: 2025,
  periodQuarter: 4,
  closingPrice: figure(35100),
  bookValuePerShare: figure(22074),
  epsLastFourQuarters: 4459,
  priceToBook: 1.59,
  priceToEarnings: 7.87,
};
const Q1: ValuationPointDto = {
  periodYear: 2026,
  periodQuarter: 1,
  closingPrice: figure(35420),
  bookValuePerShare: figure(22930),
  epsLastFourQuarters: 4428,
  priceToBook: 1.54,
  priceToEarnings: 8,
};

describe('Valuation', () => {
  beforeEach(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
  afterEach(() => vi.unstubAllGlobals());

  async function render(points: ValuationPointDto[]) {
    TestBed.configureTestingModule({ imports: [Valuation], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Valuation);
    fixture.componentRef.setInput('points', points);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    return {
      element,
      typePrice: async (price: string) => {
        const input = element.querySelector('input')!;
        input.value = price;
        input.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      },
      results: () =>
        [...element.querySelectorAll('.result')].map((p) =>
          p.textContent.replace(/\s+/g, ' ').trim(),
        ),
    };
  }

  it('shows the range of the past quarters before a price is typed in', async () => {
    const { element, results } = await render([Q4, Q1]);

    expect(results()).toEqual(['Past 2 quarters: 1.54 to 1.59.', 'Past 2 quarters: 7.87 to 8.']);
    expect(element.querySelector('.your-price')).toBeNull();
  });

  it('divides the typed price by the newest figures and draws it in both charts', async () => {
    const { element, typePrice, results } = await render([Q4, Q1]);

    await typePrice('40000');

    expect(results()[0]).toContain('At your price: 1.74.'); // 40000 / 22930
    expect(results()[1]).toContain('At your price: 9.03.'); // 40000 / 4428
    expect(element.querySelectorAll('.your-price')).toHaveLength(2);
  });

  it('uses the last known book value when the newest report has none, and says its quarter', async () => {
    const { element, typePrice, results } = await render([
      Q4,
      { ...Q1, bookValuePerShare: null, priceToBook: null },
    ]);

    await typePrice('40000');

    expect(results()[0]).toContain('At your price: 1.81.'); // 40000 / 22074
    expect(element.querySelector('.basis')!.textContent).toContain('22,074 HUF (2025 Q4)');
  });

  it('asks for a price above zero', async () => {
    const { element, typePrice } = await render([Q4, Q1]);

    await typePrice('0');

    expect(element.querySelector('#share-price-help')!.textContent).toContain(
      'Enter a price above 0.',
    );
    expect(element.querySelector('.your-price')).toBeNull();
  });

  it('lists the newest quarter first, with links to the source page', async () => {
    const { element } = await render([Q4, Q1]);

    const rows = [...element.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.querySelector('th')!.textContent)).toEqual(['2026 Q1', '2025 Q4']);
    expect(rows[0].querySelector('a')!.getAttribute('href')).toBe('/documents/doc-1?page=2');
  });

  it('is hidden when no ratio can be calculated', async () => {
    const { element } = await render([{ ...Q1, priceToBook: null, priceToEarnings: null }]);

    expect(element.querySelector('section')).toBeNull();
  });
});
