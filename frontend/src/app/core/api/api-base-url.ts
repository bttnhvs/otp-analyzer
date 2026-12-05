import type { HttpInterceptorFn } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';

// Set at build time: angular.json "define" (empty), overridden by `ng build --define`.
// Empty in development, where the dev server proxies /api to the backend (proxy.conf.json).
// In production the frontend and the backend are on different hosts, e.g. https://api.example.com.
declare const API_BASE_URL: string;

// The build-time value as an injectable, so tests can provide their own.
export const API_BASE = new InjectionToken<string>('API_BASE', {
  providedIn: 'root',
  factory: () => API_BASE_URL,
});

// The API services keep writing '/api/...'; this sends it to the backend's host.
// Registered after authInterceptor, which recognizes API requests by their '/api/' prefix.
export const apiBaseUrlInterceptor: HttpInterceptorFn = (request, next) => {
  const base = inject(API_BASE);
  return next(
    request.url.startsWith('/api/') ? request.clone({ url: `${base}${request.url}` }) : request,
  );
};
