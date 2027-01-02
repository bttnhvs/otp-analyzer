import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthApi } from '../../core/api/auth';
import { AuthStore } from '../../core/auth/auth-store';
import { t } from '../../core/i18n/language';

@Component({
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()">
      <h1>{{ t('Create an account') }}</h1>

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
        autocomplete="new-password"
        aria-describedby="password-error"
        [attr.aria-invalid]="form.controls.password.touched && form.controls.password.invalid"
      />
      @if (form.controls.password.touched && form.controls.password.invalid) {
        <p class="field-error" id="password-error">{{ t('Use 8 to 128 characters.') }}</p>
      }

      @if (error()) {
        <p class="form-error" role="alert">{{ error() }}</p>
      }

      <button type="submit" class="primary" [disabled]="submitting()">
        {{ submitting() ? t('Creating account…') : t('Register') }}
      </button>
      <p>
        {{ t('Already registered?') }} <a routerLink="/login">{{ t('Log in') }}</a>
      </p>
    </form>
  `,
})
export class Register {
  protected readonly t = t;

  private readonly authApi = inject(AuthApi);
  private readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);

  // Same password rules as the backend RegisterDto.
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    this.authApi.register(this.form.getRawValue()).subscribe({
      next: (response) => {
        this.authStore.setSession(response);
        void this.router.navigateByUrl('/');
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.error.set(
          err.status === 409
            ? t('This email is already registered.')
            : t('Registration failed. Please try again.'),
        );
      },
    });
  }
}
