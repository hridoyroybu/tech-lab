import { Observable, Observer, Subscription } from 'rxjs';

/**
 * Only the newest request counts. Choosing "shipped" and then quickly
 * "pending" sends two requests, and the first answer may arrive last. Starting
 * a new request here drops the old one, so it can't overwrite the newer list.
 */
export class Latest {
  private running?: Subscription;

  run<T>(call: Observable<T>, then: Partial<Observer<T>>): void {
    this.cancel();
    this.running = call.subscribe(then);
  }
  cancel(): void { this.running?.unsubscribe(); }
}
