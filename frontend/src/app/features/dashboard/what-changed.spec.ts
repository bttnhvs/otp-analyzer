import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { MetricSeriesDto } from '../../core/api/metrics';
import { setLanguage } from '../../core/i18n/language';
import { ChatStore } from '../chat/chat-store';
import { WhatChanged } from './what-changed';

const CREATE = { method: 'POST', url: '/api/conversations' };

function series(
  key: string,
  betterWhen: MetricSeriesDto['betterWhen'],
  q2: number,
  q3: number | null,
): MetricSeriesDto {
  return {
    key,
    names: { hu: key, en: key },
    unit: '%',
    betterWhen,
    points: [q2, q3].map((value, i) => ({
      id: `${key}-${i}`,
      periodYear: 2026,
      periodQuarter: i + 2,
      value,
      manuallyEdited: false,
      documentId: `doc-${i + 2}`,
      documentTitle: 'Report',
      sourcePage: 2,
      sourceSnippet: null,
    })),
  };
}

describe('WhatChanged', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<WhatChanged>;
  let element: HTMLElement;

  async function render(metrics: MetricSeriesDto[]) {
    TestBed.configureTestingModule({
      imports: [WhatChanged],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(WhatChanged);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('metrics', metrics);
    fixture.detectChanges();
    httpTesting.expectOne('/api/conversations').flush([]);
    await fixture.whenStable();
  }

  const cells = (row: number) =>
    [...element.querySelectorAll(`tbody tr:nth-child(${row}) > *`)].map((cell) =>
      cell.textContent.replace(/\s+/g, ' ').trim(),
    );

  it('shows the value with its source, the change and whether it is better', async () => {
    await render([series('ROE', 'higher', 22.2, 24.7), series('CET1', 'higher', 17.6, null)]);

    expect(element.querySelector('h2')!.textContent).toBe('What changed in 2026 Q3');
    expect(cells(1)).toEqual([
      'ROE 24.7% page 2 of the report with ROE',
      '+2.5 pp better Why?',
      '–',
    ]);
    expect(element.querySelector('tbody a')!.getAttribute('href')).toBe('/documents/doc-3?page=2');
    expect(cells(2)).toEqual(['CET1 not found', '–', '–']);
  });

  it('neither judges the share price nor asks why it changed', async () => {
    await render([series('CLOSING_PRICE', null, 45950, 42700)]);

    expect(element.querySelector('.verdict')).toBeNull();
    expect(element.querySelector('button')).toBeNull();
  });

  it.each([
    ['NIM', "the group's NIM"],
    ['ROE', "the group's profit after tax, and with it the ROE"],
  ])('asks the chat why %s changed, worded like the reports', async (key, subject) => {
    await render([series(key, 'higher', 22.2, 24.7)]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    element.querySelector('button')!.click();
    httpTesting.expectOne(CREATE).flush({ id: 'conv-1', title: 'New', createdAt: '' });

    expect(navigate).toHaveBeenCalledWith(['/chat', 'conv-1']);
    expect(TestBed.inject(ChatStore).takeQuestion('conv-1')).toBe(
      `In 3Q 2026, what explains the q-o-q change in ${subject}, from 22.2% to 24.7%?`,
    );
  });

  it('says so when the conversation cannot be created', async () => {
    await render([series('ROE', 'higher', 22.2, 24.7)]);

    element.querySelector('button')!.click();
    httpTesting.expectOne(CREATE).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element.querySelector('[role=alert]')!.textContent).toContain('Try again');
    expect(element.querySelector('button')!.disabled).toBe(false);
  });

  it('shows nothing without any value', async () => {
    await render([]);

    expect(element.querySelector('section')).toBeNull();
  });

  it('is in Hungarian too, with the question', async () => {
    setLanguage('hu');
    try {
      await render([series('NIM', 'higher', 22.2, 24.7)]);
      expect(cells(1)).toEqual([
        'NIM 24,7% 2. oldal a jelentésben: NIM',
        '+2,5 %‑pont jobb Miért?',
        '–',
      ]);

      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      element.querySelector('button')!.click();
      httpTesting.expectOne(CREATE).flush({ id: 'conv-1', title: 'New', createdAt: '' });

      expect(TestBed.inject(ChatStore).takeQuestion('conv-1')).toBe(
        "Mi magyarázza a csoport következő mutatójának változását az előző negyedévhez képest: NIM, 22,2% → 24,7%? (In 3Q 2026, what explains the q-o-q change in the group's NIM?)",
      );
    } finally {
      setLanguage('en');
    }
  });
});
