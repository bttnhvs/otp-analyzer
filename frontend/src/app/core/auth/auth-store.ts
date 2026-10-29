import { Injectable, computed, signal } from '@angular/core';
import type { AuthResponse, PublicUser } from '../api/auth';

const TOKEN_KEY = 'otp-analyzer.accessToken';

// Holds the logged-in session. The token is kept in localStorage so a page reload does not log the user out.
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly _token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  private readonly _user = signal<PublicUser | null>(null);

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._token() !== null);

  setSession({ accessToken, user }: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, accessToken);
    this._token.set(accessToken);
    this._user.set(user);
  }
}
