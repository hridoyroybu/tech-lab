import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Route, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';

// Run the guard as the online build would: no backend.
jest.mock('./app-mode', () => {
  const real = jest.requireActual('./app-mode');
  return { ...real, isPageAvailable: (url: string) => real.isPageAvailable(url, false) };
});

import { backendGuard, withBackendGuard } from './backend.guard';

function run(url: string) {
  return TestBed.runInInjectionContext(() =>
    backendGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
}

describe('backendGuard (no backend)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('sends a page that needs the backend to /local-only', () => {
    const result = run('/dataflow-hub/jobs');
    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/local-only?page=%2Fdataflow-hub');
  });

  it('lets browser-only pages and the home page through', () => {
    expect(run('/hashing')).toBe(true);
    expect(run('/')).toBe(true);
  });
});

describe('withBackendGuard', () => {
  it('adds the guard first to every route except redirects', () => {
    const other = () => true;
    const routes: Route[] = [
      { path: 'a', canActivate: [other] },
      { path: 'b' },
      { path: 'old', redirectTo: 'a' },
    ];
    const [a, b, old] = withBackendGuard(routes);
    expect(a.canActivate).toEqual([backendGuard, other]);
    expect(b.canActivate).toEqual([backendGuard]);
    expect(old.canActivate).toBeUndefined();
  });
});
