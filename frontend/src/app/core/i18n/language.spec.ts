import { formatNumber, formatPercent, formatSigned } from './format';
import { HU, HU_SERVER } from './hu';
import { language, setLanguage, t, translateServerText } from './language';

// The placeholders of a text, e.g. ["from", "to"].
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('language', () => {
  afterEach(() => {
    setLanguage('en');
    localStorage.clear();
  });

  it('translates a text and fills in its values', () => {
    expect(t('page {page}', { page: 2 })).toBe('page 2');

    setLanguage('hu');

    expect(language()).toBe('hu');
    expect(t('page {page}', { page: 2 })).toBe('2. oldal');
    expect(localStorage.getItem('otp-analyzer.language')).toBe('hu');
  });

  it('keeps every placeholder in the Hungarian texts', () => {
    for (const [en, hu] of Object.entries(HU)) {
      expect(placeholders(hu), en).toEqual(placeholders(en));
    }
    for (const [en, hu] of Object.entries(HU_SERVER)) {
      expect(hu!.split('#').length, en).toBe(en.split('#').length);
    }
  });

  it('translates the messages of the backend, whatever number is in them', () => {
    const message = 'Daily limit reached (10 per 24 hours). Please try again later.';
    expect(translateServerText(message)).toBe(message);

    setLanguage('hu');

    expect(translateServerText(message)).toBe(
      'Elérted a napi keretet (10 kérés 24 óránként). Próbáld újra később.',
    );
    expect(translateServerText('Something new')).toBe('Something new');
  });

  it('writes numbers the way the language does', () => {
    expect(formatNumber(42700.5)).toBe('42,700.5');
    setLanguage('hu');
    // Hungarian separates thousands with a no-break space.
    expect(formatNumber(42700.5)).toBe('42\u00a0700,5');
    expect(formatSigned(1.25)).toBe('+1,25');
    expect(formatPercent(0.165)).toBe('16,5%');
  });
});
