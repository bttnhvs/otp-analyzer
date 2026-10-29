import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthStore } from './auth-store';

// For app pages: logged-out users are sent to the login page.
export const authGuard: CanActivateFn = () => {
  return inject(AuthStore).isLoggedIn() || inject(Router).createUrlTree(['/login']);
};

// For the login and register pages: logged-in users have nothing to do there.
export const guestGuard: CanActivateFn = () => {
  return !inject(AuthStore).isLoggedIn() || inject(Router).createUrlTree(['/']);
};
