import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeClassDiagram } from '../../shared/components/diagrams/testing/check-diagram';
import { linesMissingIn, syntaxErrors } from '../../shared/components/diagrams/testing/check-lesson';
import { SIMPLE } from '../solid/content/simple-principles';
import { SOLID } from '../solid/content/solid-principles';
import { BEHAVIORAL } from './content/behavioral';
import { CREATIONAL } from './content/creational';
import { linesWith } from './content/lines';
import { PATTERN_CODE } from './content/pattern-code.generated';
import { STRUCTURAL } from './content/structural';
import { COMPARISONS, FINDER } from './content/together';
import type { PatternId } from './content/types';
import { DEMOS } from './demos';

const ALL = [...CREATIONAL, ...STRUCTURAL, ...BEHAVIORAL];

/** Runs a demo by pressing buttons, and returns what the reader would see. */
function play(id: PatternId) {
  const lines: string[] = [];
  const demo = DEMOS[id](line => lines.push(line));
  const press = (label: string) => {
    const button = demo.buttons.find(b => b.label.includes(label));
    if (!button) throw new Error(`No button "${label}"`);
    if (button.off?.()) throw new Error(`"${label}" is switched off`);
    button.run();
  };
  const tile = (name: string) => demo.tiles().find(t => t.name.includes(name))?.value;
  return { demo, lines, press, tile };
}

describe('Pattern lessons', () => {
  for (const p of ALL) {
    describe(p.name, () => {
      describeClassDiagram('diagram', p.diagram);

      it('shows the code that the demo runs', () => {
        const file = readFileSync(join(__dirname, 'examples', `${p.id}.ts`), 'utf8').replace(/\r\n/g, '\n').trimEnd();
        expect(PATTERN_CODE[p.id]).toBe(file);
      });

      it('has correct code and useful marks', () => {
        expect(syntaxErrors(p.without.code)).toEqual([]);
        const lines = p.without.code.split('\n');
        for (const m of p.without.marks ?? []) expect(`line ${m}: ${lines[m - 1]?.trim() ?? ''}`).toMatch(/: .*\w/);
        for (const text of p.marks) expect({ text, lines: linesWith(PATTERN_CODE[p.id], [text]).length }).toEqual({ text, lines: 1 });
      });

      it('quotes the project correctly', () => expect(linesMissingIn(p.here.file, p.here.code)).toEqual([]));

      it('has a step-by-step flow that makes sense', () => {
        const actors = p.flow?.actors.map(a => a.id) ?? [];
        for (const s of p.flow?.steps ?? []) expect(actors).toEqual(expect.arrayContaining([s.from, s.to]));
        for (const f of p.flow?.frames ?? []) { // counted from 1
          expect(f.first).toBeGreaterThan(0);
          expect(f.last).toBeLessThanOrEqual(p.flow!.steps.length);
        }
      });

      it('links to a principle that exists', () => expect([...SOLID, ...SIMPLE].map(x => x.id)).toContain(p.principle.id));
    });
  }

  it('can find every pattern by its problem', () => {
    expect(FINDER.flatMap(g => g.pains.map(x => x.id)).sort()).toEqual(ALL.map(p => p.id).sort());
    for (const r of COMPARISONS.flatMap(c => c.rows)) expect(ALL.map(p => p.id)).toContain(r.id);
  });
});

describe('Pattern demos', () => {
  it('Singleton: two pages share one queue, also in a second demo', () => {
    const first = play('singleton');
    first.press('Report page'); first.press('Invoice page');
    expect(play('singleton').demo.tiles().map(t => t.value)).toEqual(['report 1', 'invoice 2']);
    first.press('Printer takes'); first.press('Printer takes');
    expect(first.demo.tiles()).toEqual([]);
  });

  it('Factory: the same line sends in three ways', () => {
    const d = play('factory');
    d.press('welcome'); expect(d.tile('Result')).toContain('E-mail to ana@example.com');
    d.press('SMS'); d.press('welcome'); expect(d.tile('Result')).toContain('SMS to');
    d.press('nothing'); d.press('welcome'); expect(d.tile('Result')).toContain('Nothing sent');
  });

  it('Builder: one WHERE, values apart, and a check at the end', () => {
    const d = play('builder');
    d.press('total'); d.press('newest');
    expect(d.tile('sql')).toBe('SELECT * FROM orders WHERE status = $1 AND total > $2 ORDER BY created_at DESC LIMIT 50');
    expect(d.tile('values')).toBe('["paid",100]');
    d.press('limit'); expect(d.tile('refuses')).toContain('500');
  });

  it('Prototype: the bad copy changes the original, clone() does not', () => {
    const d = play('prototype');
    d.press('badCopy'); d.press('boss'); expect(d.tile('Original')).toContain('The boss');
    d.press('Start again'); d.press('clone'); d.press('boss');
    expect(d.tile('Original')).toBe('My birthday · Ana, Ben · blue');
    expect(d.tile('Copy')).toBe('Office party · Ana, Ben, The boss · red');
  });

  it('Adapter: translates both directions', () => {
    const d = play('adapter');
    d.press('pay(1250)'); expect(d.tile('shop')).toBe('ok: true, "Paid"');
    d.press('pay(15000)'); expect(d.tile('shop')).toContain('Not enough money');
    expect(d.lines).toContain('  SEND_MONEY("12.50", "EUR") → 0');
  });

  it('Decorator: retry hides the error, cache saves the second call', () => {
    const d = play('decorator');
    d.press('today'); expect(d.tile('Answer')).toBe('Network error');
    d.press('WithRetry'); d.press('WithCache'); d.press('today');
    expect(d.tile('Answer')).toContain('sunny');
    expect(d.tile('Layers')).toBe('cache( retry( server ) )');
    const before = d.lines.filter(l => l.includes('server:')).length;
    d.press('today');
    expect(d.lines.filter(l => l.includes('server:'))).toHaveLength(before);
  });

  it('Facade: a virus stops everything, by hand it does not', () => {
    const d = play('facade');
    d.press('holiday'); expect(d.tile('Result')).toBe('holiday.mp4 is online, picture holiday.jpg');
    d.lines.length = 0;
    d.press('virus'); expect(d.lines.join()).not.toContain('converted');
    d.press('By hand'); expect(d.tile('Result')).toContain('online');
  });

  it('Proxy: loads late, loads once, and refuses children', () => {
    const d = play('proxy');
    const loads = () => d.lines.filter(l => l.includes('loading')).length;
    expect(loads()).toBe(0);
    d.press('Cooking'); d.press('Cooking'); expect(loads()).toBe(1);
    d.press('Zombie'); expect(d.tile('Screen')).toContain('from 18'); expect(loads()).toBe(1);
    d.press('30'); d.press('Zombie'); expect(d.tile('Screen')).toContain('▶');
  });

  it('Observer: only subscribers hear the news', () => {
    const d = play('observer');
    d.press('refill'); d.press('Screen'); d.press('refill'); d.press('Mail'); d.press('refill');
    expect(d.demo.tiles().map(t => t.value)).toEqual(['heard 2 ×', 'heard 2 ×', 'heard 0 ×']);
  });

  it('Strategy: each rule gives its own order', () => {
    const d = play('strategy');
    const first = () => d.demo.tiles()[0].name;
    expect(first()).toBe('1. Mug');
    d.press('bestRated'); expect(first()).toBe('1. Desk');
    d.press('bestSeller'); expect(first()).toBe('1. Mug');
  });

  it('Command: undo and redo, also for capital letters', () => {
    const d = play('command');
    d.press('Write'); d.press('Capital'); d.press('Write');
    expect(d.tile('Page')).toBe('HELLO dear ');
    d.press('Undo'); d.press('Undo'); expect(d.tile('Page')).toBe('Hello ');
    d.press('Redo'); d.press('Redo'); expect(d.tile('Page')).toBe('HELLO dear ');
    d.press('Undo'); d.press('Write'); expect(() => d.press('Redo')).toThrow('switched off');
  });

  it('State: each state answers in its own way', () => {
    const d = play('state');
    d.press('next'); expect(d.tile('State')).toBe('draft');
    d.press('edit'); d.press('next'); d.press('edit');
    expect(d.tile('Answer')).toContain('Not now');
    d.press('next'); expect(d.tile('State')).toBe('online');
    d.press('edit'); expect(d.tile('State')).toBe('draft');
  });
});
