import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { DebounceComponent } from './debounce.component';

describe('DebounceComponent', () => {
  let fixture: ComponentFixture<DebounceComponent>;

  /** Types a word, one letter every 100 ms. */
  function type(word: string): void {
    const input = fixture.componentInstance.inputEl.nativeElement;
    for (const letter of word) {
      input.value += letter;
      input.dispatchEvent(new Event('input'));
      tick(100);
    }
  }
  const results = () => fixture.componentInstance.lanes.map(l => [l.label, l.count, l.lastValue]);

  beforeEach(fakeAsync(() => {
    fixture = TestBed.createComponent(DebounceComponent);
    fixture.detectChanges();
  }));

  it('raw fires for every letter, debounce once at the end, throttle now and then', fakeAsync(() => {
    type('javascript');
    expect(results()).toEqual([['Raw', 10, 'javascript'], ['Debounced', 0, ''], ['Throttled', 2, 'javasc']]);

    tick(500);
    expect(results()[1]).toEqual(['Debounced', 1, 'javascript']);
  }));

  it('starts again after a reset, and stops when the page is closed', fakeAsync(() => {
    type('ab');
    tick(500);
    fixture.componentInstance.reset();
    expect(fixture.componentInstance.lanes.map(l => l.count)).toEqual([0, 0, 0]);

    fixture.destroy();
    type('cd');
    tick(500);
    expect(fixture.componentInstance.lanes.map(l => l.count)).toEqual([0, 0, 0]);
  }));
});
