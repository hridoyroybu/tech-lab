import { AuthService } from '../../core/auth/auth.service';
import { JwtComponent } from './jwt.component';

describe('JwtComponent', () => {
  const part = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const token = (payload: object) => `${part({ alg: 'RS256' })}.${part(payload)}.signature`;
  const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
  let lab: JwtComponent;
  let mine: string | null;
  beforeEach(() => { mine = null; lab = new JwtComponent({ getAccessToken: () => mine } as unknown as AuthService); });

  it('shows what is inside a token, also in other languages', () => {
    lab.onInput(`  ${token({ sub: 'u-1', name: 'আদা' })}  `);
    expect(lab.decoded()).toEqual({ header: { alg: 'RS256' }, payload: { sub: 'u-1', name: 'আদা' }, signature: 'signature' });
    expect(lab.error()).toBeNull();
  });

  it('loads your own token', () => {
    mine = token({ sub: 'me' });
    lab.loadMyToken();
    expect(lab.decoded()?.payload).toEqual({ sub: 'me' });
  });

  it('says whether the token is still valid', () => {
    lab.onInput(token({ exp: inSeconds(7300) }));
    expect(lab.expiryStatus).toMatchObject({ label: 'Valid', detail: 'expires in 2h' });
    lab.onInput(token({ exp: inSeconds(-90) }));
    expect(lab.expiryStatus).toMatchObject({ label: 'Expired', detail: 'expired 1m ago' });
  });

  it('explains what is wrong with a text that is not a token', () => {
    lab.onInput('hello');
    expect(lab.error()).toContain('exactly 3 parts');
    lab.onInput('a.b.c');
    expect(lab.error()).toContain('Could not decode');
    lab.onInput('');
    expect([lab.error(), lab.decoded()]).toEqual([null, null]);
  });
});
