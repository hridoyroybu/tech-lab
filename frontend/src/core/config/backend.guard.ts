import { inject } from '@angular/core';
import { CanActivateFn, Route, Router } from '@angular/router';
import { featureForUrl, isPageAvailable } from './app-mode';

/**
 * Sends pages that need the backend to /local-only when the app runs
 * without one (online). With a backend it lets every page through.
 */
export const backendGuard: CanActivateFn = (_route, state) => {
  if (isPageAvailable(state.url)) return true;
  const page = featureForUrl(state.url)?.route ?? state.url;
  return inject(Router).createUrlTree(['/local-only'], { queryParams: { page } });
};

/**
 * Adds `backendGuard` to every top-level route, so no route has to remember it.
 * The guard itself decides per URL. Redirect-only routes are skipped
 * (Angular does not allow guards on them; their target is guarded anyway).
 */
export function withBackendGuard(routes: Route[]): Route[] {
  return routes.map(r =>
    r.redirectTo !== undefined ? r : { ...r, canActivate: [backendGuard, ...(r.canActivate ?? [])] },
  );
}
