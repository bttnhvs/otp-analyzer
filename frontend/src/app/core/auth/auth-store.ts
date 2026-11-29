import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthApi, type AuthResponse, type PublicUser } from '../api/auth';

const TOKEN_KEY = 'otp-analyzer.accessToken';

// Holds the logged-in session. The token is kept in localStorage so a page reload does not log the user out.
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly authApi = inject(AuthApi);

  private readonly _token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  private readonly _user = signal<PublicUser | null>(null);

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._token() !== null);
  // The shared demo account can read and chat, but not upload, delete or correct (the backend enforces it;
  // the UI only hides what would fail).
  readonly isDemo = computed(() => this._user()?.isDemo === true);

  setSession({ accessToken, user }: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, accessToken);
    this._token.set(accessToken);
    this._user.set(user);
  }

  // Runs once at app start: a stored token only says "was logged in", so load the user it belongs to.
  // An expired or invalid token gets a 401, and the auth interceptor clears the session.
  async restoreSession(): Promise<void> {
    if (!this._token()) {
      return;
    }
    try {
      this._user.set(await firstValueFrom(this.authApi.me()));
    } catch {
      // Backend unreachable or token rejected: start the app anyway; the guard decides what to show.
    }
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    this._token.set(null);
    this._user.set(null);
  }
}
