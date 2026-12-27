import { highlight } from './highlight';

describe('highlight', () => {
  /** The words of one kind, for example all keywords. */
  const all = (code: string, kind: string) => highlight(code).flat().filter(t => t.kind === kind).map(t => t.text);

  it('never changes the code itself', () => {
    const code = "// hi\nconst a = `x\ny`;\n\n  if (a !== 'b') { go(1_000); } /* two\nlines */";
    expect(highlight(code).map(line => line.map(t => t.text).join('')).join('\n')).toBe(code);
  });

  it('recognises comments, texts, numbers, types and calls', () => {
    const code = "const lot = new ParkingLot(12, 'A'); lot.enter(car); // park";
    expect(all(code, 'keyword')).toEqual(['const', 'new']);
    expect(all(code, 'type')).toEqual(['ParkingLot']);
    expect(all(code, 'number')).toEqual(['12']);
    expect(all(code, 'string')).toEqual(["'A'"]);
    expect(all(code, 'call')).toEqual(['enter']);
    expect(all(code, 'comment')).toEqual(['// park']);
  });

  it('is not fooled by look-alikes', () => {
    expect(all('map.delete(key)', 'keyword')).toEqual([]);
    expect(all('count--; next()', 'comment')).toEqual([]);
    expect(all("'// not a comment'", 'comment')).toEqual([]);
    expect(all('SELECT 1 -- a comment', 'comment')).toEqual(['-- a comment']);
  });
});
