import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { AuthStore } from './core/auth/auth-store';
import { setLanguage } from './core/i18n/language';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideServiceWorker('ngsw-worker.js', { enabled: false }),
      ],
    }).compileComponents();
  });

  afterEach(() => setLanguage('en'));

  it('shows login and register links when logged out', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const header: HTMLElement = fixture.nativeElement.querySelector('header');

    expect(header.querySelector('nav')).toBeNull();
    expect(header.textContent).toContain('Log in');
    expect(header.textContent).toContain('Register');
  });

  it('shows the navigation, the email and a logout button when logged in', async () => {
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token-1',
      user: { id: 'user-1', email: 'anna@example.com', isDemo: false },
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const header: HTMLElement = fixture.nativeElement.querySelector('header');

    expect(header.querySelector('nav')?.textContent).toContain('Home');
    expect(header.textContent).toContain('anna@example.com');
    expect(header.querySelector('button')?.textContent).toContain('Log out');
  });

  it('shows the disclaimer on every page, also when logged out', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const footer: HTMLElement = fixture.nativeElement.querySelector('footer');

    expect(footer.textContent).toContain('Not investment advice.');
    expect(footer.textContent).toContain('check them against the source document');
    expect(footer.textContent).toContain('not affiliated with or endorsed by OTP Bank');
  });

  it('switches to Hungarian and back', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = element.querySelector<HTMLButtonElement>('.language')!;
    expect(button.textContent.trim()).toBe('Magyar');

    button.click();
    await fixture.whenStable();

    expect(element.querySelector('header')!.textContent).toContain('Bejelentkezés');
    expect(element.querySelector('footer')!.textContent).toContain('Nem befektetési tanács.');
    expect(button.textContent.trim()).toBe('English');

    button.click();
    await fixture.whenStable();
    expect(element.querySelector('header')!.textContent).toContain('Log in');
  });
});
