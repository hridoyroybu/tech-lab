import { Component, OnDestroy, AfterViewInit, ElementRef, ViewChild } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { fromEvent, Subject } from 'rxjs';
import { debounceTime, throttleTime, takeUntil } from 'rxjs/operators';

interface Lane {
  label: string;
  description: string;
  count: number;
  lastValue: string;
  times: number[];
  color: string;
}

@Component({
  selector: 'app-debounce',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './debounce.component.html',
  styleUrl: './debounce.component.scss',
})
export class DebounceComponent implements AfterViewInit, OnDestroy {
  @ViewChild('inputEl') inputEl!: ElementRef<HTMLInputElement>;

  readonly delay = 500;

  lanes: Lane[] = [
    {
      label: 'Raw',
      description: 'Every keystroke fires immediately.',
      count: 0, lastValue: '', times: [], color: '#6366f1',
    },
    {
      label: 'Debounced',
      description: `Fires only after ${this.delay} ms of silence. Use for search inputs — avoids a request on every letter.`,
      count: 0, lastValue: '', times: [], color: '#f59e0b',
    },
    {
      label: 'Throttled',
      description: `Fires at most once per ${this.delay} ms no matter how fast you type. Use for scroll/resize handlers.`,
      count: 0, lastValue: '', times: [], color: '#10b981',
    },
  ];

  private destroy$ = new Subject<void>();

  ngAfterViewInit(): void {
    const input$ = fromEvent<Event>(this.inputEl.nativeElement, 'input');

    input$.pipe(takeUntil(this.destroy$)).subscribe(e => this.record(0, e));
    input$.pipe(debounceTime(this.delay), takeUntil(this.destroy$)).subscribe(e => this.record(1, e));
    input$.pipe(throttleTime(this.delay), takeUntil(this.destroy$)).subscribe(e => this.record(2, e));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  reset(): void {
    this.lanes.forEach(l => { l.count = 0; l.lastValue = ''; l.times = []; });
    if (this.inputEl) this.inputEl.nativeElement.value = '';
  }

  private record(laneIdx: number, e: Event): void {
    const lane = this.lanes[laneIdx];
    lane.count++;
    lane.lastValue = (e.target as HTMLInputElement).value;
    lane.times = [...lane.times.slice(-19), Date.now()];
  }

  barWidth(lane: Lane): number {
    const raw = this.lanes[0].count;
    return raw === 0 ? 0 : Math.round((lane.count / raw) * 100);
  }
}
