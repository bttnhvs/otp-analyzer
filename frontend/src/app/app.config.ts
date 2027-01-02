import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { apiBaseUrlInterceptor } from './core/api/api-base-url';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthStore } from './core/auth/auth-store';
import { TranslatedTitle } from './core/i18n/translated-title';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Route params and query params arrive as component inputs (e.g. the document viewer's id and page).
    provideRouter(routes, withComponentInputBinding()),
    { provide: TitleStrategy, useExisting: TranslatedTitle },
    // XHR instead of the default fetch backend: only XHR reports upload progress (document upload).
    provideHttpClient(withXhr(), withInterceptors([authInterceptor, apiBaseUrlInterceptor])),
    // The first navigation waits for this, so the guards and the header already see the restored user.
    provideAppInitializer(() => inject(AuthStore).restoreSession()),
    // Keeps the app's own files on the device (ngsw-config.json), never the user's data.
    // Off in development, where it would serve old files after a change.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() }),
  ],
};
