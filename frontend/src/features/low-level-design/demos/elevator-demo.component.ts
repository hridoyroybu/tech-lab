import { Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { Building, Elevator, ElevatorState, NearestElevator, TakeTurns } from '../examples/elevator';
import { CallsComponent, addCall } from './calls.component';

const FLOORS = 8;
const TICK_MS = 700;
const STATE_TEXT: Record<ElevatorState, string> = { idle: 'idle', 'moving-up': '▲ up', 'moving-down': '▼ down', 'doors-open': 'doors open' };

@Component({
  selector: 'app-elevator-demo',
  standalone: true,
  imports: [CallsComponent],
  styleUrls: ['./demo.scss'],
  styles: [`
    .building { display: grid; grid-template-columns: auto minmax(90px, 1fr) minmax(90px, 1fr); gap: 0 12px; }
    .floor-button { margin: 3px 0; white-space: nowrap; }
    .floor-button.waiting { border-color: #d97706; background: var(--warning-bg); color: var(--warning-text); }
    .shaft { position: relative; border-left: 2px solid var(--border-strong); border-right: 2px solid var(--border-strong); background: repeating-linear-gradient(to bottom, var(--bg-subtle) 0 calc(12.5% - 1px), var(--border-strong) calc(12.5% - 1px) 12.5%); }
    .car { position: absolute; left: 5px; right: 5px; height: calc(12.5% - 5px); display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 4px; background: #4f46e5; color: #fff; font-size: 0.78rem; font-weight: 700; }
    .car.open { background: #059669; }
    .panel { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
    .panel button { min-width: 2rem; padding: 4px 8px; }
    .panel button.waiting { border-color: #d97706; background: var(--warning-bg); color: var(--warning-text); }
    @media (prefers-reduced-motion: no-preference) { .car { transition: bottom 0.6s linear, background 0.2s; } }
  `],
  template: `
    <div class="demo">
      <div class="bar">
        <button type="button" class="main" (click)="toggle()">{{ timer ? 'Pause' : 'Run' }}</button>
        <button type="button" (click)="tick()" [disabled]="!!timer">One tick</button>
        <button type="button" (click)="rushHour()">Busy morning</button>
        <span class="grow"></span>
        <span class="small">Dispatcher:</span>
        <button type="button" [class.on]="!turns" (click)="useTurns(false)">NearestElevator</button>
        <button type="button" [class.on]="turns" (click)="useTurns(true)">TakeTurns</button>
      </div>

      <div class="building">
        <div>
          @for (floor of floorsDown; track floor) {
            <div><button type="button" class="floor-button" [class.waiting]="isWaiting(floor)" (click)="call(floor)" [attr.aria-label]="'Call an elevator to floor ' + floor">Floor {{ floor }} · call</button></div>
          }
        </div>
        @for (e of building.elevators; track e.name) {
          <div class="shaft" role="img" [attr.aria-label]="'Elevator ' + e.name + ' on floor ' + e.floor + ', ' + text(e)">
            <div class="car" [class.open]="e.state === 'doors-open'" [style.bottom.%]="e.floor * 12.5 + 0.3">{{ e.name }} · {{ text(e) }}</div>
          </div>
        }
      </div>

      @for (e of building.elevators; track e.name) {
        <div class="panel">
          <span class="small">Inside {{ e.name }}, go to:</span>
          @for (floor of floorsUp; track floor) { <button type="button" [class.waiting]="e.plannedStops.includes(floor)" (click)="goTo(e, floor)" [attr.aria-label]="'Elevator ' + e.name + ' to floor ' + floor">{{ floor }}</button> }
        </div>
      }
      <p class="said" aria-live="polite">{{ said }}</p>
      <p class="small">Average wait: <strong>{{ average }}</strong> · Floors driven: <strong>{{ driven }}</strong>. Press "Busy morning" with both rules and compare.</p>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class ElevatorDemoComponent implements OnInit, OnDestroy {
  @Output() readonly state = new EventEmitter<string>();
  readonly floorsUp = Array.from({ length: FLOORS }, (_, i) => i);
  readonly floorsDown = [...this.floorsUp].reverse();
  building = this.build();
  turns = false;
  said = 'Press "call" on some floors, then "Run". Orange = somebody is waiting.';
  calls: string[] = [];
  driven = 0;
  timer: ReturnType<typeof setInterval> | null = null;
  private clock = 0;
  private waiting = new Map<number, number>(); // floor → since which tick
  private waits: number[] = [];

  get average(): string {
    return this.waits.length ? `${(this.waits.reduce((a, b) => a + b, 0) / this.waits.length).toFixed(1)} ticks` : '–';
  }

  ngOnInit(): void { this.emit(); }
  ngOnDestroy(): void { this.pause(); }

  text(e: Elevator): string { return STATE_TEXT[e.state]; }
  isWaiting(floor: number): boolean { return this.waiting.has(floor); }

  toggle(): void {
    if (this.timer) this.pause();
    else this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  tick(): void {
    const before = this.building.elevators.map(e => e.floor);
    this.building.tick();
    this.clock++;
    this.building.elevators.forEach((e, i) => {
      this.driven += Math.abs(e.floor - before[i]);
      const since = this.waiting.get(e.floor);
      if (e.state !== 'doors-open' || since === undefined) return;
      this.waiting.delete(e.floor);
      this.waits.push(this.clock - since);
      this.said = `${e.name} opens its doors on floor ${e.floor}. Wait: ${this.clock - since} ticks.`;
    });
    if (this.timer && this.building.elevators.every(e => e.state === 'idle')) {
      this.pause();
      this.said = 'All done. Nobody is waiting any more.';
    }
    this.emit();
  }

  call(floor: number): void {
    const elevator = this.building.call(floor);
    if (!this.waiting.has(floor)) this.waiting.set(floor, this.clock);
    this.said = `${elevator.name} will come to floor ${floor}. Distances now: ${this.building.elevators.map(e => `${e.name} = ${e.distanceTo(floor)}`).join(', ')}.`;
    this.log(`building.call(${floor}) → ${elevator.name}`);
  }

  goTo(e: Elevator, floor: number): void {
    this.building.goTo(e, floor);
    this.log(`building.goTo(${e.name}, ${floor})   // stops: ${e.plannedStops.join(', ')}`);
  }

  useTurns(turns: boolean): void {
    this.turns = turns;
    this.building.dispatcher = turns ? new TakeTurns() : new NearestElevator();
    this.log(`building.dispatcher = new ${turns ? 'TakeTurns' : 'NearestElevator'}()`);
    this.said = 'New rule, same building. The elevators do not notice.';
  }

  /** The same calls for both rules, so the numbers can be compared. */
  rushHour(): void {
    this.pause();
    this.building = this.build();
    this.useTurns(this.turns);
    this.waiting.clear();
    this.waits = [];
    this.driven = 0;
    for (const floor of [1, 6, 2, 5, 3]) this.call(floor);
    this.said = 'A stands on floor 0, B on floor 7. Five people press a button at the same time.';
    this.toggle();
  }

  private pause(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private build(): Building { return new Building(FLOORS, [new Elevator('A', 0), new Elevator('B', 7)], new NearestElevator()); }
  private emit(): void { this.state.emit(this.building.elevators[0].state); }
  private log(line: string): void { this.calls = addCall(this.calls, line); }
}
