import { linesMissingIn, syntaxErrors } from '../../../shared/components/diagrams/testing/check-lesson';
import { describeClassDiagram } from '../../../shared/components/diagrams/testing/check-diagram';
import { applyEffect } from '../change-simulator.component';
import { SIMPLE } from './simple-principles';
import { SOLID } from './solid-principles';
import { QUIZ, SITUATIONS } from './together';

const ALL = [...SOLID, ...SIMPLE];

describe('Design principles', () => {
  for (const p of ALL) {
    describe(p.id, () => {
      for (const side of ['before', 'after'] as const) {
        describeClassDiagram(`${side}, no change`, p.simulator[side]);
        for (const c of p.simulator.changes) {
          describeClassDiagram(`${side}, "${c.wish}"`, applyEffect(p.simulator[side], c[side]));
          it(`${side}, "${c.wish}": edits only classes that exist`, () => {
            const ids = p.simulator[side].rows.flat().map(b => b.id);
            for (const id of c[side].edit) expect(ids).toContain(id);
          });
        }
      }

      it('shows code without typing mistakes, and marks lines that exist', () => {
        for (const snippet of p.pairs.flatMap(x => [x.bad, x.good])) {
          const isJsonSample = snippet.code.includes('{ "total"') || /^(providers|constructor)/m.test(snippet.code);
          if (!isJsonSample) expect({ snippet: snippet.title, errors: syntaxErrors(snippet.code) }).toEqual({ snippet: snippet.title, errors: [] });
          const lines = snippet.code.split('\n');
          for (const m of snippet.marks ?? []) expect(`${snippet.title} line ${m}: ${lines[m - 1]?.trim() ?? ''}`).toMatch(/: .+/);
        }
      });

      it('quotes the project correctly', () => expect(linesMissingIn(p.here.file, p.here.code)).toEqual([]));
    });
  }

  it('has a fair quiz', () => {
    for (const q of QUIZ) {
      expect(q.options).toContain(q.right);
      expect(syntaxErrors(q.code)).toEqual([]);
    }
    for (const s of SITUATIONS) for (const id of s.ids) expect(ALL.map(p => p.id)).toContain(id);
  });
});
