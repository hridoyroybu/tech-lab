import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { AuthCallbackComponent } from './auth-callback.component';
import { AuthService } from './auth.service';

describe('AuthCallbackComponent: coming back from the login page', () => {
  const exchangeCode = jest.fn();
  const navigate = jest.fn();

  async function comeBackWith(query: Record<string, string>): Promise<string | null> {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: Router, useValue: { navigate } },
        { provide: AuthService, useValue: { exchangeCode } },
      ],
    });
    const page = TestBed.createComponent(AuthCallbackComponent).componentInstance;
    await page.ngOnInit();
    return page.error;
  }

  beforeEach(() => {
    exchangeCode.mockReset().mockResolvedValue(undefined);
    navigate.mockReset();
    jest.spyOn(console, 'log').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('trades the code for tokens and opens the home page', async () => {
    expect(await comeBackWith({ code: 'abc' })).toBeNull();
    expect(exchangeCode).toHaveBeenCalledWith('abc');
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('says what went wrong at the login page', async () => {
    expect(await comeBackWith({ error: 'access_denied', error_description: 'You said no' })).toBe('Cognito error: You said no');
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it('says so when there is no code, or when the code is refused', async () => {
    expect(await comeBackWith({})).toContain('No authorization code');

    TestBed.resetTestingModule();
    exchangeCode.mockRejectedValue({ error: { error: 'invalid_grant' } });
    expect(await comeBackWith({ code: 'old' })).toBe('Token exchange failed: invalid_grant');
    expect(navigate).not.toHaveBeenCalled();
  });
});
