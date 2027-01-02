import { language } from './language';

const NUMBER = { maximumFractionDigits: 2 };
const SIGNED = { maximumFractionDigits: 2, signDisplay: 'exceptZero' } as const;
const PERCENT = { style: 'percent', maximumFractionDigits: 1 } as const;

// Creating an Intl.NumberFormat is slow, so there is one of each per language.
const formats = {
  en: {
    number: new Intl.NumberFormat('en', NUMBER),
    signed: new Intl.NumberFormat('en', SIGNED),
    percent: new Intl.NumberFormat('en', PERCENT),
  },
  hu: {
    number: new Intl.NumberFormat('hu', NUMBER),
    signed: new Intl.NumberFormat('hu', SIGNED),
    percent: new Intl.NumberFormat('hu', PERCENT),
  },
};

// "1,403.5", in Hungarian "1403,5".
export function formatNumber(value: number): string {
  return formats[language()].number.format(value);
}

// "+1.2", "-3", "0".
export function formatSigned(value: number): string {
  return formats[language()].signed.format(value);
}

// 0.165 → "16.5%".
export function formatPercent(share: number): string {
  return formats[language()].percent.format(share);
}
