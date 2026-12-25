// The Low Level Design and Design Patterns pages show the same code that their
// demos run. This script copies the example files into data files. Run it after
// changing an example:
//   npm run examples
// A unit test fails when you forget it.
import { readFileSync, writeFileSync } from 'node:fs';

const PAGES = [
  {
    folder: 'low-level-design', out: 'example-code.generated.ts', constant: 'EXAMPLE_CODE',
    names: ['parking-lot', 'vending-machine', 'lru-cache', 'seat-booking', 'split-expenses', 'elevator'],
  },
  {
    folder: 'design-patterns', out: 'pattern-code.generated.ts', constant: 'PATTERN_CODE',
    names: ['singleton', 'factory', 'builder', 'prototype', 'adapter', 'decorator', 'facade', 'proxy', 'observer', 'strategy', 'command', 'state'],
  },
];

for (const { folder, out, constant, names } of PAGES) {
  const feature = new URL(`../src/features/${folder}/`, import.meta.url);
  const entries = names.map(name => {
    const code = readFileSync(new URL(`examples/${name}.ts`, feature), 'utf8').replace(/\r\n/g, '\n').trimEnd();
    return `  ${JSON.stringify(name)}: ${JSON.stringify(code)},`;
  });
  writeFileSync(new URL(`content/${out}`, feature), `// Written by scripts/example-code.mjs. Do not edit.\nexport const ${constant} = {\n${entries.join('\n')}\n} as const;\n`);
  console.log(`${folder}: ${names.length} examples written`);
}
