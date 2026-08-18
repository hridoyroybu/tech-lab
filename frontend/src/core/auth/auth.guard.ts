import { CanActivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';

/**
 * Route guard: lets authenticated users through; otherwise triggers the
 * Cognito login redirect and blocks navigation until tokens come back.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);

  if (auth.isAuthenticated()) return true;

  auth.login();
  return false;
};
