import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthStore } from './auth-store';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let authStore: AuthStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    authStore = TestBed.inject(AuthStore);
  });

  function logIn() {
    authStore.setSession({
      accessToken: 'token-1',
      user: { id: 'user-1', email: 'anna@example.com', isDemo: false },
    });
  }

  it('adds the bearer token to API requests', () => {
    logIn();

    http.get('/api/auth/me').subscribe();

    const request = httpTesting.expectOne('/api/auth/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-1');
  });

  it('sends no token when logged out', () => {
    http.get('/api/health').subscribe();

    expect(httpTesting.expectOne('/api/health').request.headers.has('Authorization')).toBe(false);
  });

  it('logs out and goes to the login page when the token is rejected', () => {
    logIn();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    http.get('/api/auth/me').subscribe({ error: () => undefined });
    httpTesting.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(authStore.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('otp-analyzer.accessToken')).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
