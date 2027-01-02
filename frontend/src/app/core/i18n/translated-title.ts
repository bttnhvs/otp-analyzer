import { DOCUMENT, Injectable, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, type RouterStateSnapshot } from '@angular/router';
import type { Text } from './hu';
import { language, t } from './language';

// The browser tab's title and the page's lang attribute in the current language.
// The routes have their English title, which is the key of the translation.
@Injectable({ providedIn: 'root' })
export class TranslatedTitle extends TitleStrategy {
  private readonly page = signal<Text | null>(null);

  constructor() {
    super();
    const title = inject(Title);
    const { documentElement } = inject(DOCUMENT);
    effect(() => {
      const page = this.page();
      title.setTitle(page ? `${t(page)} – OTP Analyzer` : 'OTP Analyzer');
      documentElement.lang = language(); // tells screen readers how to pronounce the page
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.page.set((this.buildTitle(snapshot) as Text | undefined) ?? null);
  }
}
