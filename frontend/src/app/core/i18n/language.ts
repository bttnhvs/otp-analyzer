import { signal } from '@angular/core';
import { HU, HU_SERVER, type Text } from './hu';

export type Language = 'en' | 'hu';

const STORAGE_KEY = 'otp-analyzer.language';

// One language for the whole app. A signal outside of a service, so plain functions (formatValue…) can read it
// too: every template and computed() that uses them updates when the language changes.
const current = signal<Language>(initialLanguage());
export const language = current.asReadonly();

export function setLanguage(value: Language): void {
  localStorage.setItem(STORAGE_KEY, value);
  current.set(value);
}

// The user's choice, or else the language of the browser.
function initialLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'en' || saved === 'hu') {
    return saved;
  }
  return navigator.language.startsWith('hu') ? 'hu' : 'en';
}

// The text in the current language. The English text is the key, so templates stay readable, and a text
// without a Hungarian version does not compile. "{name}" is replaced by params.name.
export function t(text: Text, params: Record<string, string | number> = {}): string {
  const translated = current() === 'hu' ? HU[text] : text;
  return translated.replace(/\{(\w+)\}/g, (placeholder, name) => `${params[name] ?? placeholder}`);
}

// For texts that come from the backend, in English. An unknown one is shown as it is.
// The numbers in them can differ ("10 per 24 hours"), so the dictionary has "#" in their place.
export function translateServerText(text: string): string {
  const known = HU_SERVER[text.replace(/\d+/g, '#')];
  if (current() === 'en' || known === undefined) {
    return text;
  }
  const numbers = text.match(/\d+/g) ?? [];
  return known.replace(/#/g, () => numbers.shift() ?? '');
}
