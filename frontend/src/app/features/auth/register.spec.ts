import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Register } from './register';

describe('Register', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  async function fill(
    fixture: ReturnType<typeof TestBed.createComponent<Register>>,
    password: string,
  ) {
    const element: HTMLElement = fixture.nativeElement;
    const email = element.querySelector<HTMLInputElement>('#email')!;
    const passwordInput = element.querySelector<HTMLInputElement>('#password')!;
    email.value = 'anna@example.com';
    email.dispatchEvent(new Event('input'));
    passwordInput.value = password;
    passwordInput.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  it('rejects a password shorter than 8 characters before calling the API', async () => {
    const fixture = TestBed.createComponent(Register);
    await fixture.whenStable();

    await fill(fixture, 'short');

    expect(fixture.nativeElement.querySelector('.field-error').textContent).toContain(
      '8 to 128 characters',
    );
    httpTesting.expectNone('/api/auth/register');
  });

  it('shows a message when the email is already registered', async () => {
    const fixture = TestBed.createComponent(Register);
    await fixture.whenStable();

    await fill(fixture, 'secret-password');
    httpTesting
      .expectOne('/api/auth/register')
      .flush(null, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'already registered',
    );
  });
});
