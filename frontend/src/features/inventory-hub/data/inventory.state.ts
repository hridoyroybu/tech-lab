import { Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject } from 'rxjs';
import { describeError, InventoryApi } from './inventory.api';
import { Me } from './inventory.models';

/** What all tabs share: who the user is, the message at the top, and "data changed". */
@Injectable({ providedIn: 'root' })
export class InventoryState {
  readonly me = signal<Me | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);
  /** Goes up after an import, so the open tab loads again. */
  readonly version = signal(0);
  readonly importing = signal(false);
  /** Tells the layout to show the progress bar now instead of at its next check. */
  readonly importStarted$ = new Subject<void>();

  constructor(private api: InventoryApi) {}

  get isAdmin(): boolean { return this.me()?.isAdmin ?? false; }

  loadMe(): void {
    this.api.me().subscribe({ next: me => this.me.set(me), error: e => this.fail(e) });
  }

  importStarted(): void { this.importing.set(true); this.importStarted$.next(); }

  ok(text: string): void { this.notice.set({ kind: 'ok', text }); }
  fail(err: HttpErrorResponse): void { this.notice.set({ kind: 'error', text: describeError(err) }); }

  /** Runs a change, shows the result, then calls `then` with the answer. */
  run<T>(call: Observable<T>, message: string | ((result: T) => string), then?: (result: T) => void): void {
    call.subscribe({
      next: result => {
        this.ok(typeof message === 'string' ? message : message(result));
        then?.(result);
      },
      error: e => this.fail(e),
    });
  }

  shardOf(regionId: string): number | null {
    return this.me()?.regions.find(r => r.regionId === regionId)?.shardId ?? null;
  }
}
