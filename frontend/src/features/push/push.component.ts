import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

type SetupState = 'checking' | 'unsupported' | 'denied' | 'ready' | 'subscribed';

interface SendResult {
  sent: number;
  failed: number;
  removed: number;
  total: number;
}

@Component({
  selector: 'app-push',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './push.component.html',
  styleUrl: './push.component.scss',
})
export class PushComponent implements OnInit, OnDestroy {
  private readonly base = `${environment.apiBaseUrl}/api/push`;
  private sw: ServiceWorkerRegistration | null = null;
  private subscription: PushSubscription | null = null;

  state: SetupState = 'checking';
  permissionState: NotificationPermission = 'default';

  subscribing = false;
  sending = false;
  sendResult: SendResult | null = null;
  serverSubscribers = 0;

  receivedNotifs: { title: string; body: string; at: Date }[] = [];

  private swMessageHandler = (event: MessageEvent) => {
    if (event.data?.type === 'push-received') {
      this.receivedNotifs = [
        { title: event.data.title, body: event.data.body, at: new Date() },
        ...this.receivedNotifs,
      ].slice(0, 5);
    }
  };

  notifTitle = 'Hello from Tech Lab! 👋';
  notifBody  = 'This notification was pushed from the server via Web Push.';

  // ── Lifecycle ────────────────────────────────────────────────
  /** Boot push setup and listen for the service worker's "push-received" messages. */
  ngOnInit(): void {
    this.init();
    navigator.serviceWorker?.addEventListener('message', this.swMessageHandler);
  }

  /** Detach the SW message handler so it doesn't leak past this view. */
  ngOnDestroy(): void {
    navigator.serviceWorker?.removeEventListener('message', this.swMessageHandler);
  }

  /**
   * Detects browser support / permission, registers the push service worker,
   * and reflects the current subscription state into the UI. The "subscribed
   * but server forgot about us" sync is handled globally by PushRegistrationService.
   */
  private async init(): Promise<void> {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      this.state = 'unsupported';
      return;
    }

    this.permissionState = Notification.permission;

    if (this.permissionState === 'denied') {
      this.state = 'denied';
      return;
    }

    try {
      this.sw = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
      const existing = await this.sw.pushManager.getSubscription();
      if (existing) {
        this.subscription = existing;
        this.state = 'subscribed';
        // Re-registration + VAPID key validation is handled globally by
        // PushRegistrationService (runs on every app load via AppComponent).
      } else {
        this.state = 'ready';
      }
      this.loadStatus();
    } catch {
      this.state = 'ready'; // SW failed but we can still show the UI
    }
  }

  private loadStatus(): void {
    this.http.get<{ subscribers: number }>(`${this.base}/status`).subscribe({
      next: ({ subscribers }) => { this.serverSubscribers = subscribers; },
    });
  }

  // ── Subscribe ────────────────────────────────────────────────
  /**
   * Three-step push subscribe: fetch the VAPID public key, ask the browser
   * for a PushSubscription (this also triggers the permission prompt), then
   * POST the subscription to the backend so it can target this client.
   */
  async subscribe(): Promise<void> {
    if (!this.sw) return;
    this.subscribing = true;

    try {
      // 1. Get the VAPID public key from the server
      const { publicKey } = await this.http
        .get<{ publicKey: string }>(`${this.base}/vapid-public-key`)
        .toPromise() as { publicKey: string };

      // 2. Ask browser for push permission + subscription
      const sub = await this.sw.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: this.urlBase64ToUint8Array(publicKey),
      });

      this.subscription = sub;
      this.permissionState = Notification.permission;

      // 3. Send subscription to backend
      await this.http.post(`${this.base}/subscribe`, sub.toJSON()).toPromise();
      this.state = 'subscribed';
      this.loadStatus();
    } catch (err) {
      this.permissionState = Notification.permission;
      if (Notification.permission === 'denied') this.state = 'denied';
      console.error('[Push] Subscribe failed:', err);
    } finally {
      this.subscribing = false;
    }
  }

  // ── Unsubscribe ───────────────────────────────────────────────
  /** Tears down the browser subscription AND tells the server to drop the endpoint. */
  async unsubscribe(): Promise<void> {
    if (!this.subscription) return;
    const endpoint = this.subscription.endpoint;
    await this.subscription.unsubscribe();
    this.subscription = null;
    this.http.delete(`${this.base}/unsubscribe`, { body: { endpoint } }).subscribe({
      next: () => { this.loadStatus(); },
    });
    this.state = 'ready';
    this.sendResult = null;
  }

  // ── Send ──────────────────────────────────────────────────────
  /** Asks the backend to fan-out a Web Push to all stored subscribers. */
  sendNotification(): void {
    this.sending = true;
    this.sendResult = null;
    this.http.post<SendResult>(`${this.base}/send`, {
      title: this.notifTitle,
      body: this.notifBody,
      url: '/push',
    }).subscribe({
      next: (result) => {
        this.sendResult = result;
        this.sending = false;
        this.loadStatus();
      },
      error: () => { this.sending = false; },
    });
  }

  // ── Helpers ───────────────────────────────────────────────────
  // Convert VAPID public key (base64url) to Uint8Array for pushManager.subscribe()
  private urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
  }

  get canSend(): boolean {
    return this.state === 'subscribed' && !!this.notifTitle && !!this.notifBody;
  }

  constructor(private http: HttpClient) {}
}
