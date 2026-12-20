import { Injectable, signal } from '@angular/core';

/** One message shown as a popup in the corner of the app. */
export interface MessagePopup {
  id: number;
  title: string;
  body: string;
}

/** How long a popup stays before it closes by itself. */
export const POPUP_MS = 8000;
/** Older popups are dropped beyond this, so a burst cannot fill the screen. */
export const MAX_POPUPS = 3;

/** The parts of a Firebase message we read (same shape as its MessagePayload). */
export interface IncomingMessage {
  notification?: { title?: string; body?: string };
  data?: Record<string, string>;
}

/** Turns an incoming message into the title and text to show. */
export function toPopupText(msg: IncomingMessage): { title: string; body: string } {
  const n = msg.notification ?? {};
  const d = msg.data ?? {};
  return {
    title: n.title || d['title'] || 'New message',
    body: n.body || d['body'] || '',
  };
}

/**
 * Holds the popups on screen. Kept apart from NotificationService so the
 * app shell can draw popups without loading Firebase on every page.
 */
@Injectable({ providedIn: 'root' })
export class MessagePopupsService {
  private nextId = 1;
  readonly popups = signal<MessagePopup[]>([]);

  show(text: { title: string; body: string }): void {
    const popup: MessagePopup = { id: this.nextId++, ...text };
    this.popups.update(list => [...list, popup].slice(-MAX_POPUPS));
    setTimeout(() => this.dismiss(popup.id), POPUP_MS);
  }

  dismiss(id: number): void {
    this.popups.update(list => list.filter(p => p.id !== id));
  }
}
