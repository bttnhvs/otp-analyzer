import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  type WritableSignal,
  inject,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthApi, type AuthResponse } from '../../core/api/auth';
import { AuthStore } from '../../core/auth/auth-store';
import { t } from '../../core/i18n/language';

// After this long without an answer, the login explains why it is slow.
export const SLOW_LOGIN_MS = 5000;

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="intro">
      <h1>{{ t("Ask OTP Bank's reports") }}</h1>
      <p>
        {{
          t(
            "An AI assistant that answers from the bank's public reports, with the page of every source."
          )
        }}
      </p>
      <button type="button" class="primary" [disabled]="submitting()" (click)="tryDemo()">
        {{ t('Try the demo') }}
      </button>
      <p class="hint">
        {{ t('No account needed: a shared, read-only library of OTP Bank reports.') }}
      </p>
      @if (slow()) {
        <p role="status">
          {{
            t(
              'The server is waking up. It sleeps when nobody uses it, so this can take up to a minute.'
            )
          }}
        </p>
      }
      @if (demoError(); as message) {
        <p class="error" role="alert">{{ message }}</p>
      }

      <figure>
        <figcaption>{{ t('Example answer') }}</figcaption>
        <p class="question">
          {{ t('What was the return on equity in the first quarter of 2026?') }}
        </p>
        <p>
          {{ t("In the first quarter of 2026, OTP Group's return on equity was 12.8%") }}
          <b>[1]</b>.
        </p>
        <p class="source">
          <b>1</b> OTP Bank 1Q 2026 results
          <span>2026 Q1 · {{ t('page {page}', { page: 2 }) }}</span>
        </p>
      </figure>
    </section>

    <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()">
      <h2>{{ t('Log in') }}</h2>

      <label for="email">{{ t('Email') }}</label>
      <input
        id="email"
        type="email"
        formControlName="email"
        autocomplete="email"
        aria-describedby="email-error"
        [attr.aria-invalid]="form.controls.email.touched && form.controls.email.invalid"
      />
      @if (form.controls.email.touched && form.controls.email.invalid) {
        <p class="field-error" id="email-error">{{ t('Enter a valid email address.') }}</p>
      }

      <label for="password">{{ t('Password') }}</label>
      <input
        id="password"
        type="password"
        formControlName="password"
        autocomplete="current-password"
        aria-describedby="password-error"
        [attr.aria-invalid]="form.controls.password.touched && form.controls.password.invalid"
      />
      @if (form.controls.password.touched && form.controls.password.invalid) {
        <p class="field-error" id="password-error">{{ t('Enter your password.') }}</p>
      }

      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }

      <button type="submit" [disabled]="submitting()">
        {{ submitting() ? t('Logging in…') : t('Log in') }}
      </button>
      <p>
        {{ t('No account yet?') }} <a routerLink="/register">{{ t('Register') }}</a>
      </p>
    </form>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
      align-items: center;
      gap: 3rem;
      max-width: 64rem;
      margin: 0 auto;
      padding: 2rem 0;
    }

    .intro {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 1rem;
      font-size: 1.125rem;

      .primary {
        padding: 0.75rem 1.5rem;
      }
    }

    h1,
    p {
      margin: 0;
    }

    h1 {
      font-size: clamp(2.25rem, 5vw, 3.25rem);
      line-height: 1.05;
      letter-spacing: -0.03em;
      text-wrap: balance;
    }

    .hint,
    figcaption,
    .source span {
      color: var(--color-muted);
      font-size: 0.875rem;
    }

    .error {
      color: var(--color-danger);
    }

    figure {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      width: 100%;
      margin: 1rem 0 0;
      padding: 1.25rem;
      border-radius: var(--radius);
      background: var(--color-surface);
      font-size: 1rem;
    }

    .question {
      align-self: flex-end;
      padding: 0.625rem 0.875rem;
      border-radius: var(--radius) var(--radius) 0.25rem var(--radius);
      background: var(--color-raised);
    }

    .source {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 0.75rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--color-border);

      span {
        margin-left: auto;
      }
    }

    b {
      color: var(--color-accent);
    }
  `,
})
export class Login {
  protected readonly t = t;

  private readonly authApi = inject(AuthApi);
  private readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);

  // NonNullableFormBuilder: controls reset to '' instead of null, so the value type is plain `string`.
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly submitting = signal(false);
  // Shown next to the button that failed.
  protected readonly error = signal<string | null>(null);
  protected readonly demoError = signal<string | null>(null);
  // The free host puts the backend to sleep after 15 idle minutes; the first request wakes it up.
  protected readonly slow = signal(false);

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.start(this.authApi.login(this.form.getRawValue()), this.error, (err) =>
      err.status === 401 ? t('Wrong email or password.') : t('Login failed. Please try again.'),
    );
  }

  protected tryDemo(): void {
    this.start(this.authApi.demo(), this.demoError, (err) =>
      err.status === 404
        ? t('The demo is not available here.')
        : t('Could not open the demo. Please try again.'),
    );
  }

  // Both ways in end the same: store the session and go home, or show why it failed.
  private start(
    request: Observable<AuthResponse>,
    error: WritableSignal<string | null>,
    errorMessage: (err: HttpErrorResponse) => string,
  ): void {
    this.submitting.set(true);
    this.error.set(null);
    this.demoError.set(null);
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
        error.set(errorMessage(err));
      },
    });
  }
}
