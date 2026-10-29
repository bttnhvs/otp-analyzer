import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthStore } from './auth-store';

// Adds the access token to every API request, and logs the user out when the backend rejects it.
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const authStore = inject(AuthStore);
  const router = inject(Router);
  const token = authStore.token();

  if (!token || !request.url.startsWith('/api/')) {
    return next(request);
  }

  const authorized = request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  return next(authorized).pipe(
    catchError((error: unknown) => {
      // 401 on a request that carried a token: it expired or is no longer valid.
      if (error instanceof HttpErrorResponse && error.status === 401) {
        authStore.logout();
        void router.navigateByUrl('/login');
      }
      return throwError(() => error);
    }),
  );
};
