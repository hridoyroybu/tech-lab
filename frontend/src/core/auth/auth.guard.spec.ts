import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';

describe('authGuard', () => {
  const login = jest.fn();
  const open = (isAuthenticated: boolean) => {
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { isAuthenticated: () => isAuthenticated, login } }] });
    return TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
  };
  beforeEach(() => login.mockClear());

  it('lets a signed-in user through', () => {
    expect(open(true)).toBe(true);
    expect(login).not.toHaveBeenCalled();
  });

  it('sends everybody else to the login page', () => {
    expect(open(false)).toBe(false);
    expect(login).toHaveBeenCalledTimes(1);
  });
});
