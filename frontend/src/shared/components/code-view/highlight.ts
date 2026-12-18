/** A very small TypeScript / SQL colouring helper. Enough for short lesson code; not a parser. */

export interface Token { text: string; kind: 'comment' | 'string' | 'keyword' | 'type' | 'number' | 'call' | 'plain' }

const KEYWORDS = new Set((
  'abstract as async await break case catch class const constructor continue default delete do else enum export extends false finally for from function get ' +
  'if implements import in instanceof interface let new null of private protected public readonly return set static super switch this throw true try type ' +
  'typeof undefined void while yield ' +
  'SELECT UPDATE SET WHERE AND OR INSERT INTO VALUES RETURNING FROM BEGIN COMMIT ROLLBACK FOR ON CONFLICT NOTHING'
).split(' '));

const PATTERN = new RegExp([
  /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/|--[^\n]*)/.source,
  /(?<string>'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)/.source,
  /(?<number>\b\d[\d_.]*\b)/.source,
  /(?<word>[A-Za-z_$@][\w$]*)/.source,
].join('|'), 'g');

/** Splits code into lines of coloured pieces. */
export function highlight(code: string): Token[][] {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of code.matchAll(PATTERN)) {
    const text = match[0];
    const at = match.index ?? 0;
    // "count--" is not a SQL comment.
    if (text.startsWith('--') && /[\w)\]]/.test(code[at - 1] ?? '')) continue;
    if (at > last) tokens.push({ text: code.slice(last, at), kind: 'plain' });
    tokens.push({ text, kind: kindOf(match, code) });
    last = at + text.length;
  }
  if (last < code.length) tokens.push({ text: code.slice(last), kind: 'plain' });
  return intoLines(tokens);
}

function kindOf(match: RegExpMatchArray, code: string): Token['kind'] {
  const groups = match.groups ?? {};
  if (groups['comment']) return 'comment';
  if (groups['string']) return 'string';
  if (groups['number']) return 'number';
  const word = match[0];
  const at = match.index ?? 0;
  if (KEYWORDS.has(word) && code[at - 1] !== '.') return 'keyword';
  if (word.startsWith('@') || /^[A-Z][a-zA-Z]*[a-z]/.test(word)) return 'type';
  return code[at + word.length] === '(' ? 'call' : 'plain';
}

function intoLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    token.text.split('\n').forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ text: part, kind: token.kind });
    });
  }
  return lines;
}
