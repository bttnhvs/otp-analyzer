import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from './auth-store';

const TOKEN_KEY = 'otp-analyzer.accessToken';

describe('AuthStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function setUp() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return {
      store: TestBed.inject(AuthStore),
      httpTesting: TestBed.inject(HttpTestingController),
    };
  }

  it('restores the user of a stored token after a reload', async () => {
    localStorage.setItem(TOKEN_KEY, 'token-1');
    const { store, httpTesting } = setUp();

    const restoring = store.restoreSession();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: 'user-1', email: 'anna@example.com', isDemo: false });
    await restoring;

    expect(store.isLoggedIn()).toBe(true);
    expect(store.user()?.email).toBe('anna@example.com');
  });

  it('does not call the API without a stored token', async () => {
    const { store, httpTesting } = setUp();

    await store.restoreSession();

    httpTesting.expectNone('/api/auth/me');
    expect(store.isLoggedIn()).toBe(false);
  });

  it('logout forgets the token', () => {
    localStorage.setItem(TOKEN_KEY, 'token-1');
    const { store } = setUp();

    store.logout();

    expect(store.isLoggedIn()).toBe(false);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});
