import { buildExtractionPrompt, describePeriod } from './extraction-prompt.js';
import { METRIC_DEFINITIONS } from './metric-definitions.js';

describe('buildExtractionPrompt', () => {
  const nim = METRIC_DEFINITIONS.find((d) => d.key === 'NIM')!;

  it('names the metric, basis, period and unit, then the excerpts with their pages', () => {
    const [system, user] = buildExtractionPrompt(
      nim,
      { periodYear: 2026, periodQuarter: 1 },
      [
        { pageNumber: 4, content: 'Net interest margin 4.1%' },
        { pageNumber: 9, content: 'Nettó kamatmarzs 4,1%' },
      ],
    );

    expect(system.role).toBe('system');
    expect(system.content).toContain('Never guess');
    expect(user.content).toContain(
      'Metric: Net interest margin (Hungarian: Nettó kamatmarzs)',
    );
    expect(user.content).toContain(
      'Row label in tables (start of it): Net interest margin',
    );
    expect(user.content).toContain(`Basis: ${nim.basis}`);
    expect(user.content).toContain('Column heading in tables: 1Q 2026');
    expect(user.content).toContain(
      'Period: the quarter 2026 Q1 alone (not year-to-date)',
    );
    expect(user.content).toContain('Stored in: %');
    expect(user.content).toContain(
      '[page 4]\nNet interest margin 4.1%\n\n[page 9]\nNettó kamatmarzs 4,1%',
    );
  });
});

describe('describePeriod', () => {
  const quarter = { periodYear: 2026, periodQuarter: 1 };
  const year = { periodYear: 2025, periodQuarter: null };

  it('asks for the quarter alone or the full year for a flow like profit', () => {
    expect(describePeriod({ timing: 'period' }, quarter)).toBe(
      'the quarter 2026 Q1 alone (not year-to-date)',
    );
    expect(describePeriod({ timing: 'period' }, year)).toBe(
      'the full year 2025',
    );
  });

  it('asks for the closing value for a balance like CET1', () => {
    expect(describePeriod({ timing: 'end-of-period' }, quarter)).toBe(
      'at the end of 2026 Q1',
    );
    expect(describePeriod({ timing: 'end-of-period' }, year)).toBe(
      'at the end of 2025',
    );
  });
});
