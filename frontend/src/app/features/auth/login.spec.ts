import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthStore } from '../../core/auth/auth-store';
import { Login, SLOW_LOGIN_MS } from './login';

describe('Login', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  async function fillAndSubmit(fixture: ReturnType<typeof TestBed.createComponent<Login>>) {
    const element: HTMLElement = fixture.nativeElement;
    const email = element.querySelector<HTMLInputElement>('#email')!;
    const password = element.querySelector<HTMLInputElement>('#password')!;
    email.value = 'anna@example.com';
    email.dispatchEvent(new Event('input'));
    password.value = 'secret-password';
    password.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  it('shows field errors and sends nothing when the form is empty', async () => {
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelectorAll('.field-error')).toHaveLength(2);
    httpTesting.expectNone('/api/auth/login');
  });

  it('stores the session and goes home after a successful login', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();

    await fillAndSubmit(fixture);
    const request = httpTesting.expectOne('/api/auth/login');
    expect(request.request.body).toEqual({
      email: 'anna@example.com',
      password: 'secret-password',
    });
    request.flush({
      accessToken: 'token-1',
      user: { id: 'user-1', email: 'anna@example.com', isDemo: false },
    });

    expect(TestBed.inject(AuthStore).token()).toBe('token-1');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('shows a message for a wrong email or password', async () => {
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();

    await fillAndSubmit(fixture);
    httpTesting
      .expectOne('/api/auth/login')
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Wrong email or password',
    );
  });

  function clickDemo(element: HTMLElement): void {
    [...element.querySelectorAll('button')]
      .find((button) => button.textContent!.includes('Try the demo'))!
      .click();
  }

  it('explains a slow answer while the server wakes up', async () => {
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    // Only now: whenStable() itself waits on timers, so it would hang on a fake clock.
    vi.useFakeTimers();
    try {
      [...element.querySelectorAll('button')]
        .find((b) => b.textContent.trim() === 'Try the demo')!
        .click();
      vi.advanceTimersByTime(SLOW_LOGIN_MS - 1);
      fixture.detectChanges();
      expect(element.querySelector('[role="status"]')).toBeNull();

      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(element.querySelector('[role="status"]')!.textContent).toContain(
        'The server is waking up',
      );

      httpTesting.expectOne('/api/auth/demo').flush(null, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();
      expect(element.querySelector('[role="status"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the demo without credentials', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();

    clickDemo(fixture.nativeElement);
    httpTesting.expectOne('/api/auth/demo').flush({
      accessToken: 'demo-token',
      user: { id: 'demo', email: 'demo@example.com', isDemo: true },
    });

    expect(TestBed.inject(AuthStore).isDemo()).toBe(true);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('says so when there is no demo account', async () => {
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();

    clickDemo(fixture.nativeElement);
    httpTesting
      .expectOne('/api/auth/demo')
      .flush({ message: 'Not set up' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'The demo is not available here.',
    );
  });
});
