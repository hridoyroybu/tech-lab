import { firebaseConfig, VAPID_KEY } from '../environments/environment';

/**
 * Whether push messages can work: the Firebase values they need are filled in.
 * They are optional. While one is missing or still a 'YOUR_…' placeholder, the
 * app runs normally and push messages stay off.
 */
export function isPushConfigured(
  config: Partial<Record<string, string>> = firebaseConfig,
  vapidKey: string | undefined = VAPID_KEY.key,
): boolean {
  return [config['apiKey'], config['projectId'], config['messagingSenderId'], config['appId'], vapidKey]
    .every(value => !!value && !value.startsWith('YOUR_'));
}
