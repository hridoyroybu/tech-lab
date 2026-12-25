import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';

const REPO = join(__dirname, '../../../../../..');

/** Lines shown on a page that do not exist in the real file (any more). */
export function linesMissingIn(path: string, shown: string): string[] {
  const real = new Set(readFileSync(join(REPO, path), 'utf8').split(/\r?\n/).map(l => l.trim()));
  return shown.split('\n').map(l => l.trim()).filter(l => !real.has(l));
}

/** Typing mistakes in lesson code. Unknown names are fine, broken syntax is not. */
export function syntaxErrors(code: string): string[] {
  const result = ts.transpileModule(code, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, experimentalDecorators: true } });
  return (result.diagnostics ?? []).map(d => ts.flattenDiagnosticMessageText(d.messageText, ' '));
}
