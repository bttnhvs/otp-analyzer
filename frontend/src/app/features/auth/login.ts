import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthApi, type AuthResponse } from '../../core/api/auth';
import { AuthStore } from '../../core/auth/auth-store';

// After this long without an answer, the login explains why it is slow.
export const SLOW_LOGIN_MS = 5000;

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()">
      <h1>Ask OTP Bank's reports</h1>
      <p>
        An AI assistant that answers from the bank's public reports, with the page of every source.
      </p>
      <div class="demo">
        <button type="button" class="primary" [disabled]="submitting()" (click)="tryDemo()">
          Try the demo
        </button>
        <p class="hint">No account needed: a shared, read-only library of OTP Bank reports.</p>
        @if (slow()) {
          <p role="status">
            The server is waking up. It sleeps when nobody uses it, so this can take up to a minute.
          </p>
        }
      </div>

      <h2>Log in</h2>

      <label for="email">Email</label>
      <input
        id="email"
        type="email"
        formControlName="email"
        autocomplete="email"
        aria-describedby="email-error"
        [attr.aria-invalid]="form.controls.email.touched && form.controls.email.invalid"
      />
      @if (form.controls.email.touched && form.controls.email.invalid) {
        <p class="field-error" id="email-error">Enter a valid email address.</p>
      }

      <label for="password">Password</label>
      <input
        id="password"
        type="password"
        formControlName="password"
        autocomplete="current-password"
        aria-describedby="password-error"
        [attr.aria-invalid]="form.controls.password.touched && form.controls.password.invalid"
      />
      @if (form.controls.password.touched && form.controls.password.invalid) {
        <p class="field-error" id="password-error">Enter your password.</p>
      }

      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }

      <button type="submit" [disabled]="submitting()">
        {{ submitting() ? 'Logging in…' : 'Log in' }}
      </button>
      <p>No account yet? <a routerLink="/register">Register</a></p>
    </form>
  `,
})
export class Login {
  private readonly authApi = inject(AuthApi);
  private readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);

  // NonNullableFormBuilder: controls reset to '' instead of null, so the value type is plain `string`.
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  // The free host puts the backend to sleep after 15 idle minutes; the first request wakes it up.
  protected readonly slow = signal(false);

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.start(this.authApi.login(this.form.getRawValue()), (err) =>
      err.status === 401 ? 'Wrong email or password.' : 'Login failed. Please try again.',
    );
  }

  protected tryDemo(): void {
    this.start(this.authApi.demo(), (err) =>
      err.status === 404
        ? 'The demo is not available here.'
        : 'Could not open the demo. Please try again.',
    );
  }

  // Both ways in end the same: store the session and go home, or show why it failed.
  private start(
    request: Observable<AuthResponse>,
    errorMessage: (err: HttpErrorResponse) => string,
  ): void {
    this.submitting.set(true);
    this.error.set(null);
    const slowTimer = setTimeout(() => this.slow.set(true), SLOW_LOGIN_MS);
    const done = () => {
      clearTimeout(slowTimer);
      this.slow.set(false);
    };

    request.subscribe({
      next: (response) => {
        done();
        this.authStore.setSession(response);
        void this.router.navigateByUrl('/');
      },
      error: (err: HttpErrorResponse) => {
        done();
        this.submitting.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
