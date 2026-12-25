import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeClassDiagram } from '../../../shared/components/diagrams/testing/check-diagram';
import { CLASS_SAMPLE, EXERCISES, METHOD_FLOW, RELATIONS, SEQUENCE_SAMPLE, STATE_SAMPLE } from './basics';
import { EXAMPLE_CODE } from './example-code.generated';
import { EXAMPLES } from './index';
import { REAL_FILES } from './inventory-order';

const REPO = join(__dirname, '../../../../..');
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

describe('The code on the page is the real code', () => {
  for (const [name, shown] of Object.entries(EXAMPLE_CODE)) {
    it(`${name}: run "npm run examples" if this fails`, () => {
      expect(shown).toBe(read(join(__dirname, `../examples/${name}.ts`)).trimEnd());
    });
  }

  for (const [path, shown] of Object.entries(REAL_FILES)) {
    it(`every line from ${path} still exists`, () => {
      const real = new Set(read(join(REPO, path)).split('\n').map(l => l.trim()));
      expect(shown.split('\n').map(l => l.trim()).filter(l => !real.has(l))).toEqual([]);
    });
  }
});

describe('Class diagrams', () => {
  for (const e of EXAMPLES) describeClassDiagram(e.title, e.diagram);
  for (const r of RELATIONS) describeClassDiagram(`relation "${r.name}"`, r.diagram);
  describeClassDiagram('sample', CLASS_SAMPLE);

  it('every class of an example diagram exists in its code', () => {
    for (const e of EXAMPLES.filter(x => x.id !== 'inventory-order')) {
      for (const box of e.diagram.rows.flat().filter(b => b.kind !== 'outside')) {
        expect(`${e.id}: ${e.code[0].text}`).toMatch(new RegExp(`(class|interface) ${box.id}\\b`));
      }
    }
  });
});

describe('Sequence and state diagrams', () => {
  it('connect only things that exist', () => {
    for (const data of [...EXAMPLES.map(e => e.flow.data), SEQUENCE_SAMPLE]) {
      const ids = data.actors.map(a => a.id);
      for (const s of data.steps) expect(ids).toEqual(expect.arrayContaining([s.from, s.to]));
    }
    for (const data of [...EXAMPLES.flatMap(e => (e.states ? [e.states.data] : [])), STATE_SAMPLE, METHOD_FLOW]) {
      const ids = data.nodes.map(n => n.id);
      for (const e of data.edges) expect(ids).toEqual(expect.arrayContaining([e.from, e.to]));
    }
  });

  it('exercises point to real examples', () => {
    for (const e of EXERCISES) expect(EXAMPLES.map(x => x.id)).toContain(e.like.id);
  });
});
