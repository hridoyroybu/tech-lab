import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { NotificationService } from './notification.service';
import { isPushConfigured } from './push-config';

jest.mock('firebase/messaging', () => ({ getMessaging: jest.fn(), getToken: jest.fn(), onMessage: jest.fn() }));
jest.mock('./push-config', () => ({ isPushConfigured: jest.fn() }));

const { isPushConfigured: realCheck } = jest.requireActual<typeof import('./push-config')>('./push-config');
const filled = { apiKey: 'a', projectId: 'b', messagingSenderId: 'c', appId: 'd' };

describe('isPushConfigured', () => {
  it('is on when every value is filled in', () => {
    expect(realCheck(filled, 'key')).toBe(true);
  });

  it('is off while a value is a placeholder, empty or missing', () => {
    expect(realCheck({ ...filled, apiKey: 'YOUR_FIREBASE_API_KEY' }, 'key')).toBe(false);
    expect(realCheck({ ...filled, appId: '' }, 'key')).toBe(false);
    expect(realCheck({ apiKey: 'a' }, 'key')).toBe(false);
    expect(realCheck(filled, 'YOUR_VAPID_KEY')).toBe(false);
  });
});

describe('NotificationService', () => {
  const requestPermission = jest.fn().mockResolvedValue('denied');
  const create = (configured: boolean) => {
    jest.mocked(isPushConfigured).mockReturnValue(configured);
    return new NotificationService({ show: jest.fn() } as never);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(window, 'Notification', { value: { requestPermission }, configurable: true });
  });

  it('never asks the visitor or touches Firebase without the Firebase values', async () => {
    const service = create(false);
    await service.requestPermission();
    service.listenForegroundMessages();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(getMessaging).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
    expect(onMessage).not.toHaveBeenCalled();
  });

  it('asks and listens once when they are filled in', async () => {
    const service = create(true);
    await service.requestPermission();
    service.listenForegroundMessages();
    service.listenForegroundMessages();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledTimes(1);
  });
});
