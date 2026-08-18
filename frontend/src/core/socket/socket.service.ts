import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SocketService {
  private socket: Socket | null = null;

  /**
   * Opens a Socket.IO connection (websocket transport only, no HTTP long-poll
   * fallback). Tokens are passed via the handshake `auth` payload so the server
   * can authenticate and derive trusted user identity before any messages are
   * exchanged. No-op if already connected.
   */
  connect(token: string, idToken?: string | null): void {
    if (this.socket?.connected) return;

    this.socket = io(environment.apiBaseUrl, {
      auth: { token, idToken },
      transports: ['websocket'],
    });

    this.socket.on('connect_error', (err) => {
      console.error('Socket connection error:', err.message);
    });
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }

  /**
   * Wraps a Socket.IO event in an Observable. The teardown function detaches
   * the handler when the subscriber unsubscribes — prevents leaks across
   * component lifecycles.
   */
  on<T>(event: string): Observable<T> {
    return new Observable<T>((observer) => {
      const handler = (data: T) => observer.next(data);
      this.socket?.on(event, handler);
      return () => {
        this.socket?.off(event, handler);
      };
    });
  }

  emit(event: string, data: unknown): void {
    this.socket?.emit(event, data);
  }

  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }
}
