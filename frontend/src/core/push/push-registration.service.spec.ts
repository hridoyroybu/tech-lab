import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { PushRegistrationService } from './push-registration.service';

describe('PushRegistrationService: telling the backend about this browser', () => {
  const wait = () => new Promise(resolve => setTimeout(resolve));
  const subscription = (key: number[]) => ({
    options: { applicationServerKey: Uint8Array.from(key).buffer }, unsubscribe: jest.fn(), toJSON: () => ({ endpoint: `key-${key}` }),
  });
  let existing: ReturnType<typeof subscription> | null;
  let signedIn: boolean;
  let http: HttpTestingController;
  const subscribe = jest.fn();

  beforeEach(() => {
    signedIn = true;
    existing = subscription([1, 2, 3]);
    subscribe.mockReset().mockResolvedValue(subscription([9]));
    const ready = Promise.resolve({ pushManager: { getSubscription: async () => existing, subscribe } });
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready }, configurable: true });
    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { isAuthenticated: () => signedIn } }],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function sync(serverKey?: number[]): Promise<void> {
    const done = TestBed.inject(PushRegistrationService).syncSubscription();
    await wait();
    if (serverKey) http.expectOne(r => r.url.endsWith('/vapid-public-key')).flush({ publicKey: btoa(String.fromCharCode(...serverKey)) });
    await done;
  }
  const registered = () => http.expectOne(r => r.url.endsWith('/subscribe')).request.body;

  it('does nothing when nobody is signed in, or push is off', async () => {
    signedIn = false;
    await sync();
    signedIn = true;
    existing = null;
    await sync();
  });

  it('registers the subscription again when the key is still right', async () => {
    await sync([1, 2, 3]);
    expect(registered()).toEqual({ endpoint: 'key-1,2,3' });
  });

  it('makes a new subscription when the server has a new key', async () => {
    await sync([9]);
    expect(existing!.unsubscribe).toHaveBeenCalled();
    expect(registered()).toEqual({ endpoint: 'key-9' });
  });
});
