import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../environments/environment';

/**
 * Runs once on app startup. If this browser already has a push subscription,
 * validates it against the server's current VAPID key and re-registers it.
 *
 * This ensures the backend's in-memory subscription store is kept in sync
 * even after backend restarts or VAPID key changes — on every page load,
 * not just when the user visits the push page.
 */
@Injectable({ providedIn: 'root' })
export class PushRegistrationService {

  private readonly base = `${environment.apiBaseUrl}/api/push`;

  constructor(private http: HttpClient, private auth: AuthService) {}

  /** Call this once from AppComponent.ngOnInit() */
  async syncSubscription(): Promise<void> {
    // Only bother if the browser supports push and the user is authenticated
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (!this.auth.isAuthenticated()) return;

    try {
      const sw = await navigator.serviceWorker.ready;
      const existing = await sw.pushManager.getSubscription();
      if (!existing) return; // not subscribed — nothing to sync

      const { publicKey } = await this.http
        .get<{ publicKey: string }>(`${this.base}/vapid-public-key`)
        .toPromise() as { publicKey: string };

      const serverKey = this.urlBase64ToUint8Array(publicKey);
      const subKey    = new Uint8Array(existing.options.applicationServerKey as ArrayBuffer);
      const keysMatch = serverKey.length === subKey.length &&
                        serverKey.every((b, i) => b === subKey[i]);

      if (keysMatch) {
        // Re-register with backend silently — keeps in-memory store current after restarts
        this.http.post(`${this.base}/subscribe`, existing.toJSON())
          .subscribe({ error: () => {} });
      } else {
        // VAPID key changed — unsubscribe old, re-subscribe with new key automatically
        await existing.unsubscribe();
        const newSub = await sw.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.urlBase64ToUint8Array(publicKey),
        });
        this.http.post(`${this.base}/subscribe`, newSub.toJSON())
          .subscribe({ error: () => {} });
      }
    } catch {
      // Non-critical — silent failure, user can always manually subscribe on the push page
    }
  }

  /** Converts a URL-safe base64 VAPID key into the byte array the PushManager API requires. */
  private urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64  = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
  }
}
