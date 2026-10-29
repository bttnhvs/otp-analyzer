import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { AuthStore } from './auth-store';
import { authGuard, guestGuard } from './auth.guard';

describe('auth guards', () => {
  // The guards ignore the route arguments, so empty stand-ins are enough.
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;
  const run = (guard: typeof authGuard) => TestBed.runInInjectionContext(() => guard(route, state));

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  function logIn() {
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token-1',
      user: { id: 'user-1', email: 'anna@example.com', isDemo: false },
    });
  }

  function urlOf(result: unknown): string {
    expect(result).toBeInstanceOf(UrlTree);
    return TestBed.inject(Router).serializeUrl(result as UrlTree);
  }

  it('authGuard sends a logged-out user to /login', () => {
    expect(urlOf(run(authGuard))).toBe('/login');
  });

  it('authGuard lets a logged-in user in', () => {
    logIn();
    expect(run(authGuard)).toBe(true);
  });

  it('guestGuard sends a logged-in user home', () => {
    logIn();
    expect(urlOf(run(guestGuard))).toBe('/');
  });

  it('guestGuard lets a logged-out user in', () => {
    expect(run(guestGuard)).toBe(true);
  });
});
