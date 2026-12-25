import { Component } from '@angular/core';
import { FreeMinutes, HourlyPrice, NearestFirst, ParkingLot, Size, SmallestFit, Spot } from '../examples/parking-lot';
import { CallsComponent, addCall, euro } from './calls.component';

const ICON: Record<Size, string> = { motorcycle: '🏍️', car: '🚗', truck: '🚚' };

@Component({
  selector: 'app-parking-demo',
  standalone: true,
  imports: [CallsComponent],
  styleUrls: ['./demo.scss'],
  styles: [`
    .floor { display: flex; flex-wrap: wrap; align-items: stretch; gap: 8px; }
    .floor-name { width: 4.2rem; align-self: center; color: var(--text-secondary); font-size: 0.82rem; font-weight: 600; }
    .spot { display: grid; justify-items: center; align-content: center; gap: 2px; height: 84px; padding: 4px; border: 2px dashed var(--border-strong); background: var(--bg-subtle); cursor: default; }
    .spot:disabled { opacity: 1; cursor: default; }
    .spot.motorcycle { width: 70px; } .spot.car { width: 96px; } .spot.truck { width: 128px; }
    .spot.full { border-style: solid; border-color: var(--brand); background: var(--brand-light); cursor: pointer; }
    .spot .car-icon { font-size: 1.6rem; line-height: 1.1; }
    .spot small { color: var(--text-secondary); font-size: 0.72rem; font-weight: 600; }
  `],
  template: `
    <div class="demo">
      <div class="bar">
        <span class="clock">{{ time }}</span>
        <button type="button" (click)="wait(15)">+15 min</button>
        <button type="button" (click)="wait(60)">+1 hour</button>
        <span class="grow"></span>
        <span class="small">SpotPicker:</span>
        <button type="button" [class.on]="!smart" (click)="usePicker(false)">NearestFirst</button>
        <button type="button" [class.on]="smart" (click)="usePicker(true)">SmallestFit</button>
      </div>
      <div class="bar">
        @for (size of sizes; track size) { <button type="button" class="main" (click)="enter(size)">{{ icon[size] }} {{ size }} arrives</button> }
      </div>
      @for (floor of [0, 1]; track floor) {
        <div class="floor">
          <span class="floor-name">Floor {{ floor }}</span>
          @for (spot of spotsOn(floor); track spot.id) {
            <button type="button" [class]="'spot ' + spot.size" [class.full]="spot.parked" [disabled]="!spot.parked" (click)="leave(spot)"
                    [attr.aria-label]="spot.parked ? spot.parked.plate + ' leaves spot ' + spot.id : 'Spot ' + spot.id + ', free, for ' + spot.size">
              @if (spot.parked; as v) { <span class="car-icon">{{ icon[v.size] }}</span><small>{{ v.plate }} · leave</small> }
              @else { <small>{{ spot.id }}</small><small>{{ spot.size }}</small> }
            </button>
          }
        </div>
      }
      <p class="said" [class.bad]="tone === 'bad'" [class.good]="tone === 'good'" aria-live="polite">{{ said }}</p>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class ParkingDemoComponent {
  readonly icon = ICON;
  readonly sizes: Size[] = ['motorcycle', 'car', 'truck'];
  smart = false;
  said = 'Let a motorcycle arrive first, then two trucks. Then try the same with SmallestFit.';
  tone: 'plain' | 'good' | 'bad' = 'plain';
  calls: string[] = [];
  private minutes = 8 * 60;
  private nextPlate = 1;
  private lot = this.build();

  get time(): string { return `${String(Math.floor(this.minutes / 60) % 24).padStart(2, '0')}:${String(this.minutes % 60).padStart(2, '0')}`; }
  spotsOn(floor: number): Spot[] { return this.lot.spots.filter(s => s.floor === floor); }

  wait(minutes: number): void { this.minutes += minutes; }

  usePicker(smart: boolean): void {
    this.smart = smart;
    this.lot = this.build();
    this.calls = addCall(this.calls, `new ParkingLot(spots, new ${smart ? 'SmallestFit' : 'NearestFirst'}(), prices)`);
    this.say('A new, empty garage with another rule. Not one line inside ParkingLot changed.');
  }

  enter(size: Size): void {
    const plate = `${size[0].toUpperCase()}-${this.nextPlate++}`;
    const ticket = this.lot.enter({ plate, size }, this.now());
    this.calls = addCall(this.calls, `lot.enter({ plate: '${plate}', size: '${size}' }, ${this.time}) → ${ticket ? `ticket ${ticket.id}, spot ${ticket.spot.id}` : 'null'}`);
    if (!ticket) {
      const wasted = this.lot.spots.some(s => s.size === size && s.parked && s.parked.size !== size);
      this.say(`No spot for this ${size}.${wasted ? ' A smaller vehicle is using a big spot. SmallestFit would avoid that.' : ''}`, 'bad');
    } else {
      this.say(`${plate} parks on ${ticket.spot.id}${ticket.spot.size !== size ? `, a ${ticket.spot.size} spot` : ''}.`, 'good');
    }
  }

  leave(spot: Spot): void {
    const ticket = this.lot.openTickets.find(t => t.spot === spot);
    if (!ticket) return;
    const cents = this.lot.leave(ticket.id, this.now());
    this.calls = addCall(this.calls, `lot.leave('${ticket.id}', ${this.time}) → ${cents} cents`);
    this.say(`${ticket.vehicle.plate} leaves and pays ${euro(cents)}.${cents ? '' : ' Less than 30 minutes is free (FreeMinutes).'}`, 'good');
  }

  private build(): ParkingLot {
    const spots = [
      new Spot('T1', 0, 'truck'), new Spot('C1', 0, 'car'), new Spot('C2', 0, 'car'), new Spot('M1', 0, 'motorcycle'),
      new Spot('T2', 1, 'truck'), new Spot('C3', 1, 'car'), new Spot('M2', 1, 'motorcycle'), new Spot('M3', 1, 'motorcycle'),
    ];
    const prices = new FreeMinutes(30, new HourlyPrice({ motorcycle: 100, car: 200, truck: 500 }));
    return new ParkingLot(spots, this.smart ? new SmallestFit() : new NearestFirst(), prices);
  }

  private now(): Date { return new Date(this.minutes * 60_000); }
  private say(text: string, tone: 'plain' | 'good' | 'bad' = 'plain'): void { this.said = text; this.tone = tone; }
}
