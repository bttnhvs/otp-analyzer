import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStore } from './core/auth/auth-store';
import { AppStatus } from './shared/app-status';
import { Disclaimer } from './shared/disclaimer';
import { language, setLanguage, t } from './core/i18n/language';
import { type Text } from './core/i18n/hu';

// The icons are SVG paths on a 24×24 grid, drawn as outlines (app.scss).
const NAV_ITEMS: { path: string; label: Text; icon: string }[] = [
  { path: '/', label: 'Home', icon: 'M3 11l9-7 9 7v9H3z' },
  { path: '/documents', label: 'Documents', icon: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7' },
  { path: '/chat', label: 'Chat', icon: 'M4 5h16v11H10l-5 4v-4H4z' },
  { path: '/dashboard', label: 'Metrics', icon: 'M4 20V10M10 20V4M16 20v-8M2 20h20' },
];

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AppStatus, Disclaimer],
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.logged-in]': 'authStore.isLoggedIn()' },
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly t = t;
  protected readonly language = language;

  protected readonly authStore = inject(AuthStore);
  protected readonly navItems = NAV_ITEMS;
  private readonly router = inject(Router);

  // The button names the other language in that language, so its speakers recognize it.
  protected switchLanguage(): void {
    setLanguage(language() === 'hu' ? 'en' : 'hu');
  }

  protected logout(): void {
    this.authStore.logout();
    void this.router.navigateByUrl('/login');
  }
}
