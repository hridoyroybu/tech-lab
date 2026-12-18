import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EqualSplit, ExactSplit, Expense, Group, Payment, PercentSplit, SplitRule } from '../examples/split-expenses';
import { CallsComponent, addCall, euro } from './calls.component';

type RuleName = 'equal' | 'percent' | 'exact';
const RULE_CLASS: Record<RuleName, string> = { equal: 'EqualSplit', percent: 'PercentSplit', exact: 'ExactSplit' };
const PEOPLE = ['Ana', 'Ben', 'Cem', 'Dia'];

@Component({
  selector: 'app-split-demo',
  standalone: true,
  imports: [FormsModule, CallsComponent],
  styleUrls: ['./demo.scss'],
  styles: [`
    form { display: grid; gap: 10px; }
    .amount { width: 6.5rem; } .share { width: 4.8rem; }
    .result { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.2rem; }
    h4 { margin: 0 0 8px; color: var(--text-heading); font-size: 0.95rem; }
    .balance { display: grid; grid-template-columns: 3rem minmax(0, 1fr) 5rem; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 0.88rem; }
    .track { position: relative; height: 18px; border-radius: 4px; background: var(--bg-subtle); }
    .track::after { content: ''; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--text-muted); }
    .fill { position: absolute; top: 0; bottom: 0; border-radius: 4px; background: #059669; left: 50%; }
    .fill.minus { left: auto; right: 50%; background: #dc2626; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    ul { margin: 0; padding: 0; list-style: none; font-size: 0.9rem; } li { padding: 5px 0; border-bottom: 1px solid var(--border); }
    @media (max-width: 720px) { .result { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="demo">
      <form (ngSubmit)="add()">
        <div class="bar">
          <select name="who" [(ngModel)]="paidBy" aria-label="Who paid">@for (p of people; track p) { <option>{{ p }}</option> }</select>
          <span class="small">paid</span>
          <input class="amount" name="amount" type="number" min="0.01" step="0.01" [(ngModel)]="amount" aria-label="Amount" required>
          <span class="small">for</span>
          <input name="title" [(ngModel)]="title" maxlength="24" aria-label="What for" required>
        </div>
        <div class="bar">
          <span class="small">SplitRule:</span>
          <button type="button" [class.on]="rule === 'equal'" (click)="useRule('equal')">EqualSplit</button>
          <button type="button" [class.on]="rule === 'percent'" (click)="useRule('percent')">PercentSplit</button>
          <button type="button" [class.on]="rule === 'exact'" (click)="useRule('exact')">ExactSplit</button>
        </div>
        <div class="bar">
          @for (p of people; track p) {
            @if (rule === 'equal') {
              <label><input type="checkbox" [name]="'in' + p" [(ngModel)]="included[p]"> {{ p }}</label>
            } @else {
              <label>{{ p }} <input class="share" type="number" min="0" step="any" [name]="'s' + p" [(ngModel)]="shares[p]">{{ rule === 'percent' ? '%' : '' }}</label>
            }
          }
          <button type="submit" class="main">Add bill</button>
        </div>
      </form>
      @if (error) { <p class="said bad" role="alert">{{ error }}</p> }

      <div class="result">
        <div>
          <h4>Balances <span class="small">(together always 0.00)</span></h4>
          @for (b of balances; track b.person) {
            <div class="balance">
              <span>{{ b.person }}</span>
              <span class="track"><span class="fill" [class.minus]="b.cents < 0" [style.width.%]="b.width"></span></span>
              <span class="num">{{ b.cents > 0 ? '+' : '' }}{{ euro(b.cents) }}</span>
            </div>
          }
        </div>
        <div>
          <h4>Who pays whom at the end</h4>
          <ul>
            @for (p of payments; track $index) { <li><strong>{{ p.from }}</strong> pays <strong>{{ p.to }}</strong> {{ euro(p.cents) }}</li> }
            @empty { <li>Nobody owes anything.</li> }
          </ul>
        </div>
      </div>
      <div>
        <h4>Bills <button type="button" (click)="reset()">Start again</button></h4>
        <ul>
          @for (e of group.history; track $index) { <li>{{ e.title }}: {{ e.paidBy }} paid {{ euro(e.cents) }}, split {{ e.rule.name }} <span class="small">({{ sharesOf(e) }})</span></li> }
          @empty { <li>No bills yet.</li> }
        </ul>
      </div>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class SplitDemoComponent {
  readonly people = PEOPLE;
  readonly euro = euro;
  group = new Group(PEOPLE);
  balances: { person: string; cents: number; width: number }[] = [];
  payments: Payment[] = [];
  calls: string[] = [];
  error = '';

  paidBy = 'Dia';
  amount: number | null = 10;
  title = 'Ice cream';
  rule: RuleName = 'equal';
  included: Record<string, boolean> = { Ana: true, Ben: true, Cem: true, Dia: false };
  shares: Record<string, number | null> = {};

  constructor() {
    this.group.add(new Expense('Hotel', 'Ana', 40000, new EqualSplit(PEOPLE)));
    this.group.add(new Expense('Dinner', 'Ben', 9000, new EqualSplit(['Ana', 'Ben', 'Cem'])));
    this.calculate();
  }

  useRule(rule: RuleName): void {
    this.rule = rule;
    this.error = '';
    this.shares = rule === 'percent' ? { Ana: 50, Ben: 25, Cem: 25, Dia: 0 } : { Ana: this.amount, Ben: 0, Cem: 0, Dia: 0 };
  }

  add(): void {
    this.error = '';
    try {
      const expense = new Expense(this.title.trim() || 'Something', this.paidBy, Math.round((this.amount ?? 0) * 100), this.buildRule());
      this.group.add(expense);
      this.calls = addCall(this.calls, `new Expense('${expense.title}', '${expense.paidBy}', ${expense.cents}, new ${RULE_CLASS[this.rule]}(…))   // shares: ${[...expense.shares.values()].join(' + ')}`);
      this.calculate();
    } catch (e) {
      this.error = (e as Error).message;
    }
  }

  reset(): void {
    this.group = new Group(PEOPLE);
    this.calls = [];
    this.error = '';
    this.calculate();
  }

  sharesOf(e: Expense): string { return [...e.shares].map(([person, cents]) => `${person} ${euro(cents)}`).join(', '); }

  private buildRule(): SplitRule {
    if (this.rule === 'equal') return new EqualSplit(PEOPLE.filter(p => this.included[p]));
    const given = PEOPLE.map(p => [p, Number(this.shares[p] ?? 0)] as const).filter(([, n]) => n > 0);
    return this.rule === 'percent' ? new PercentSplit(new Map(given)) : new ExactSplit(new Map(given.map(([p, n]) => [p, Math.round(n * 100)])));
  }

  private calculate(): void {
    const all = [...this.group.balances()];
    const most = Math.max(1, ...all.map(([, cents]) => Math.abs(cents)));
    this.balances = all.map(([person, cents]) => ({ person, cents, width: (Math.abs(cents) / most) * 50 }));
    this.payments = this.group.settleUp();
  }
}
