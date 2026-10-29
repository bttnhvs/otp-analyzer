import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthStore } from './core/auth/auth-store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // XHR instead of the default fetch backend: only XHR reports upload progress (document upload).
    provideHttpClient(withXhr(), withInterceptors([authInterceptor])),
    // The first navigation waits for this, so the guards and the header already see the restored user.
    provideAppInitializer(() => inject(AuthStore).restoreSession()),
  ],
};
