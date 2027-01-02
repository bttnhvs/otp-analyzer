import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { filter, map } from 'rxjs';
import { AuthStore } from '../core/auth/auth-store';
import { t } from '../core/i18n/language';

// Messages about the app itself: no internet connection, or a new version is ready.
// The service worker opens the app from the device, so it also opens without a connection,
// and it keeps showing the version it opened until the page is loaded again.
@Component({
  selector: 'app-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'status', // screen readers announce a message when it appears
    '(window:offline)': 'online.set(false)',
    '(window:online)': 'reconnected()',
  },
  template: `
    @if (!online()) {
      <p>{{ t('No internet connection. The figures, documents and chat need one.') }}</p>
    } @else if (updateReady()) {
      <p>
        {{ t('A new version of the app is ready.') }}
        <button type="button" (click)="reload()">{{ t('Reload') }}</button>
      </p>
    }
  `,
  styles: `
    p {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin: 0;
      padding: 0.625rem 1rem;
      border-radius: var(--radius-small);
      background: var(--color-raised);
    }

    button {
      flex: none;
      padding: 0.25rem 0.75rem;
      border-color: var(--color-control-border);
    }
  `,
})
export class AppStatus {
  protected readonly t = t;

  private readonly authStore = inject(AuthStore);

  // Knows only whether the device has a network; a sleeping server is not "offline".
  protected readonly online = signal(navigator.onLine);

  protected readonly updateReady = toSignal(
    inject(SwUpdate).versionUpdates.pipe(
      filter((event) => event.type === 'VERSION_READY'),
      map(() => true),
    ),
    { initialValue: false },
  );

  // Opened without a connection, the app could not load the user yet.
  protected reconnected(): void {
    this.online.set(true);
    if (!this.authStore.user()) {
      void this.authStore.restoreSession();
    }
  }

  protected reload(): void {
    location.reload();
  }
}
