import { NormalizationComponent, TableDef } from './normalization.component';

describe('NormalizationComponent', () => {
  const { steps } = new NormalizationComponent();
  const problems = (table: TableDef) => table.cols.filter(c => c.highlight === 'violation' || c.highlight === 'transitive');

  it('every step still has a problem, except the last one', () => {
    expect(steps.map(s => s.tables.some(t => problems(t).length > 0))).toEqual([true, true, true, false]);
    expect(steps.map(s => !!s.problem)).toEqual([true, true, true, false]);
  });

  for (const step of steps) {
    it(`${step.badge}: every row fits its table, and keys are unique`, () => {
      for (const table of step.tables) {
        const keys = table.cols.map(c => c.key);
        const primary = table.cols.filter(c => c.highlight === 'pk').map(c => c.key);
        for (const row of table.rows) expect(Object.keys(row).sort()).toEqual([...keys].sort());
        if (primary.length) expect(new Set(table.rows.map(r => primary.map(k => r[k]).join())).size).toBe(table.rows.length);
      }
    });
  }

  it('in the last step every foreign key points to a row that exists', () => {
    const { tables } = steps.at(-1)!;
    for (const table of tables) {
      for (const { key } of table.cols.filter(c => c.highlight === 'fk')) {
        const target = tables.find(t => t.cols.some(c => c.key === key && c.highlight === 'pk'))!;
        const known = target.rows.map(r => r[key]);
        for (const row of table.rows) expect(known).toContain(row[key]);
      }
    }
  });
});
