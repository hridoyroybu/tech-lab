import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  // Open uses wildcard (*) which is incompatible with credentials — skip auth header
  // so it stays a simple request and the wildcard works as intended.
  // Restricted and Credentialed both send the real JWT: restricted shows that even a
  // perfectly-formed authenticated request is blocked when the server has no CORS config.
  if (req.url.includes('/cors-demo/open')) {
    return next(req);
  }

  // Cognito's token endpoint (direct login when there is no backend) must not
  // get our access token: it doesn't need it, and the extra header would make
  // the browser's cross-origin request fail.
  if (req.url.endsWith('/oauth2/token')) {
    return next(req);
  }

  // If Authorization is already set on the request (e.g. a raw ID token for API Gateway),
  // leave it untouched — don't overwrite with the access token.
  if (req.headers.has('Authorization')) {
    return next(req);
  }

  const token = inject(AuthService).getAccessToken();

  if (token) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(req);
};
