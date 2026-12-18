import { Component } from '@angular/core';
import { BookingService, Hold, Seat, SeatMap, SeatStatus } from '../examples/seat-booking';
import { CallsComponent, addCall, euro } from './calls.component';

interface Person {
  name: string;
  chosen: Set<string>;
  hold: Hold | null;
  /** What this person saw when the page was last refreshed. May be out of date. */
  screen: Map<string, SeatStatus>;
  message: string;
  tone: 'plain' | 'good' | 'bad';
}

const START = 20 * 3600_000; // 20:00

@Component({
  selector: 'app-seat-demo',
  standalone: true,
  imports: [CallsComponent],
  styleUrls: ['./demo.scss'],
  styles: [`
    .people { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
    .person { display: grid; gap: 10px; align-content: start; padding: 12px; border: 1px solid var(--border-strong); border-radius: 8px; background: var(--bg-subtle); }
    .person h4 { margin: 0; color: var(--text-heading); font-size: 1rem; }
    .stage { padding: 3px; border-radius: 4px; background: var(--border-strong); color: var(--text-primary); text-align: center; font-size: 0.7rem; }
    .seats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
    .seat { padding: 8px 0; text-align: center; font-size: 0.8rem; }
    .seat.chosen { border-color: #4f46e5; background: #4f46e5; color: #fff; }
    .seat.held { border-color: #d97706; background: var(--warning-bg); color: var(--warning-text); }
    .seat.booked { background: var(--border-strong); color: var(--text-secondary); text-decoration: line-through; }
    .seat.mine { border-color: #059669; background: var(--success-bg); color: var(--success-text); text-decoration: none; }
    .said { font-size: 0.86rem; min-height: 4.2em; }
    .legend { display: flex; flex-wrap: wrap; gap: 4px 14px; }
    @media (max-width: 720px) { .people { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="demo">
      <div class="bar">
        <span class="clock">{{ time }}</span>
        <button type="button" (click)="wait(1)">+1 min</button>
        <button type="button" (click)="wait(5)">+5 min</button>
        <label><input type="checkbox" [checked]="declined" (change)="declined = !declined"> The bank declines every card</label>
        <span class="grow"></span>
        <button type="button" (click)="reset()">Start again</button>
      </div>

      <div class="people">
        @for (p of people; track p.name) {
          <section class="person" [attr.aria-label]="'Screen of ' + p.name">
            <div class="bar"><h4>{{ p.name }}'s screen</h4><span class="grow"></span><button type="button" (click)="refresh(p)">Refresh page</button></div>
            <div class="stage">screen</div>
            <div class="seats">
              @for (s of seats; track s.id) {
                <button type="button" [class]="'seat ' + look(p, s.id)" [disabled]="!!p.hold || look(p, s.id) === 'booked' || look(p, s.id) === 'held' || look(p, s.id) === 'mine'"
                        [attr.aria-pressed]="p.chosen.has(s.id)" [attr.aria-label]="'Seat ' + s.id + ', ' + look(p, s.id)" (click)="toggle(p, s.id)">{{ s.id }}</button>
              }
            </div>
            <div class="bar">
              @if (!p.hold) {
                <button type="button" class="main" [disabled]="!p.chosen.size" (click)="hold(p)">{{ p.chosen.size ? 'Hold ' + p.chosen.size + (p.chosen.size > 1 ? ' seats' : ' seat') : 'Choose seats first' }}</button>
              } @else {
                <button type="button" class="main" (click)="pay(p)">Pay</button>
                <button type="button" (click)="cancel(p)">Cancel</button>
                <span class="small">{{ left(p.hold) }}</span>
              }
            </div>
            <p class="said" [class.bad]="p.tone === 'bad'" [class.good]="p.tone === 'good'" aria-live="polite">{{ p.message }}</p>
          </section>
        }
      </div>
      <p class="small legend"><span>Purple: chosen</span><span>Yellow: held by somebody</span><span>Grey: sold</span><span>Green: yours</span></p>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class SeatDemoComponent {
  declined = false;
  calls: string[] = [];
  people: Person[] = [];
  private now = START;
  private service = this.build();

  constructor() { this.reset(); }

  get seats(): readonly Seat[] { return this.service.map.seats; }
  get time(): string {
    const minutes = Math.floor(this.now / 60_000);
    return `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  reset(): void {
    this.now = START;
    this.service = this.build();
    this.calls = [];
    this.people = ['Ana', 'Ben'].map(name => ({ name, chosen: new Set<string>(), hold: null, screen: new Map(), tone: 'plain' as const, message: '' }));
    this.people.forEach(p => this.refresh(p));
    this.people[0].message = 'Choose two seats and hold them.';
    this.people[1].message = 'My page is not refreshed by itself. Choose the same seat as Ana and try to hold it.';
  }

  wait(minutes: number): void { this.now += minutes * 60_000; }

  refresh(p: Person): void {
    p.screen = new Map(this.seats.map(s => [s.id, s.status(this.now)]));
    p.chosen = new Set([...p.chosen].filter(id => p.screen.get(id) === 'free'));
  }

  look(p: Person, id: string): string {
    if (p.hold?.seatIds.includes(id) || p.screen.get(id) === 'booked' && this.sold.get(id) === p.name) return 'mine';
    if (p.chosen.has(id)) return 'chosen';
    return p.screen.get(id) ?? 'free';
  }

  toggle(p: Person, id: string): void { if (!p.chosen.delete(id)) p.chosen.add(id); }

  hold(p: Person): void {
    const ids = [...p.chosen].sort();
    const hold = this.service.hold(p.name, ids);
    this.log(`service.hold('${p.name}', [${ids.join(', ')}]) → ${hold ? hold.id : 'null'}`);
    p.hold = hold;
    p.chosen = new Set();
    this.refresh(p);
    if (hold) this.say(p, 'The seats are mine for five minutes.', 'good');
    else this.say(p, ids.length > 1 ? 'At least one seat was already taken, so I got none of them. My page is up to date now.' : 'Somebody was faster. My page showed an old picture, but the server checked again.', 'bad');
  }

  async pay(p: Person): Promise<void> {
    if (!p.hold) return;
    const hold = p.hold;
    p.hold = null;
    const result = await this.service.confirm(hold.id);
    this.log(`service.confirm('${hold.id}') → ${result.ok ? `booking ${result.booking.id}` : result.reason}`);
    if (result.ok) {
      hold.seatIds.forEach(id => this.sold.set(id, p.name));
      this.say(p, `Booked! ${hold.seatIds.join(' and ')} for ${euro(result.booking.cents)}.`, 'good');
    } else {
      this.say(p, result.reason === 'hold-expired' ? 'The five minutes were over. The card was not charged.' : 'Card declined. The seats are free again for everybody.', 'bad');
    }
    this.refresh(p);
  }

  cancel(p: Person): void {
    if (!p.hold) return;
    this.service.cancel(p.hold.id);
    this.log(`service.cancel('${p.hold.id}')`);
    p.hold = null;
    this.refresh(p);
    this.say(p, 'I changed my mind. The seats are free again.', 'plain');
  }

  left(hold: Hold): string {
    const minutes = Math.max(0, Math.ceil((hold.until - this.now) / 60_000));
    return minutes ? `${minutes} min left` : 'time is over';
  }

  private sold = new Map<string, string>();

  private build(): BookingService {
    this.sold = new Map();
    const seats = ['A', 'B'].flatMap(row => [1, 2, 3, 4, 5].map(n => new Seat(`${row}${n}`, row === 'A' ? 900 : 1200)));
    return new BookingService(
      new SeatMap(seats),
      { charge: async () => ({ ok: !this.declined }) },
      { now: () => this.now },
    );
  }

  private say(p: Person, message: string, tone: Person['tone']): void { p.message = message; p.tone = tone; }
  private log(line: string): void { this.calls = addCall(this.calls, `${this.time}  ${line}`); }
}
