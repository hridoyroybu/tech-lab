import type { FlowData } from '../../../shared/components/diagrams/flow-diagram.component';
import type { PrincipleId } from './types';

/** "Do I need an interface here?" The question where all principles meet. */
export const INTERFACE_FLOW: FlowData = {
  colWidth: 225, rowHeight: 112,
  nodes: [
    { id: 'start', label: 'I could add\nan interface', col: 0, row: 0 },
    { id: 'two', label: 'Are there two\nversions today?', col: 1, row: 0, kind: 'choice' },
    { id: 'outside', label: 'Is it the outside world?\n(network, time, files)', col: 1, row: 1.1, kind: 'choice' },
    { id: 'costly', label: 'Is it very expensive\nto change later?', col: 1, row: 2.2, kind: 'choice' },
    { id: 'yes1', label: 'Yes: interface\n(Open / Closed)', col: 2.45, row: 0, kind: 'good' },
    { id: 'yes2', label: 'Yes: interface\n(Dependency Inversion)', col: 2.45, row: 1.1, kind: 'good' },
    { id: 'think', label: 'Think now,\nbuild little', col: 2.45, row: 2.2, kind: 'good' },
    { id: 'no', label: 'No: write the direct version\n(KISS, YAGNI)', col: 1, row: 3.2, kind: 'bad' },
  ],
  edges: [
    { from: 'start', to: 'two' },
    { from: 'two', to: 'yes1', label: 'yes' }, { from: 'two', to: 'outside', label: 'no' },
    { from: 'outside', to: 'yes2', label: 'yes' }, { from: 'outside', to: 'costly', label: 'no' },
    { from: 'costly', to: 'think', label: 'yes' }, { from: 'costly', to: 'no', label: 'no' },
  ],
};

export const TENSIONS = [
  { a: 'Open / Closed', b: 'YAGNI', conflict: '"Prepare for new versions" against "do not prepare".', answer: 'Wait for the second version. Then build the socket, and the third one is free.' },
  { a: 'Single Responsibility', b: 'KISS', conflict: '"Split it" against "keep it in one place".', answer: 'Split when two different people ask for changes. Not because the file is long.' },
  { a: 'DRY', b: 'Single Responsibility', conflict: '"Share it" against "keep them apart".', answer: 'Must both change together? Share. Can they change alone? Copy.' },
  { a: 'Dependency Inversion', b: 'KISS', conflict: '"Put an interface in between" against "call it directly".', answer: 'Interface for the outside world, direct call for your own calculations.' },
];

export const SITUATIONS: { feel: string; ids: PrincipleId[] }[] = [
  { feel: '"I changed the e-mail text and the tax test failed."', ids: ['S'] },
  { feel: '"Every new customer means one more `else if`."', ids: ['O'] },
  { feel: '"You must not call this method for that type."', ids: ['L', 'I'] },
  { feel: '"I cannot test it without the database."', ids: ['D'] },
  { feel: '"My fake needs twelve empty methods."', ids: ['I'] },
  { feel: '"I have been searching for half an hour where this number comes from."', ids: ['KISS'] },
  { feel: '"We built this two years ago, in case …"', ids: ['YAGNI'] },
  { feel: '"We fixed this bug already, but in the other file."', ids: ['DRY'] },
];

// ── Quiz ──────────────────────────────────────────────────────

export interface Question { code: string; ask: string; options: PrincipleId[]; right: PrincipleId; why: string }

export const QUIZ: Question[] = [
  {
    ask: 'Which principle is broken most clearly?', options: ['S', 'L', 'DRY', 'YAGNI'], right: 'L',
    code: `class ReadOnlyList extends List {
  add(item: string) {
    throw new Error('This list cannot be changed');
  }
}`,
    why: '`List` promises that you can add something. The child breaks this promise, so every function that takes a `List` can crash.',
  },
  {
    ask: 'Which principle helps here?', options: ['O', 'KISS', 'L', 'I'], right: 'O',
    code: `function icon(file: string) {
  if (file.endsWith('.pdf')) return '📕';
  if (file.endsWith('.zip')) return '🗜️';
  if (file.endsWith('.mp3')) return '🎵';
  // changed 14 times this year
}`,
    why: 'New versions come all the time, and each one edits old code. A table `{ pdf: "📕", … }` is enough. You do not need classes.',
  },
  {
    ask: 'The only notifier in the program is e-mail. What is wrong?', options: ['D', 'YAGNI', 'S', 'DRY'], right: 'YAGNI',
    code: `const registry = new NotifierRegistry();
registry.register('email', new EmailNotifierFactory());
const notifier = registry.resolve('email').create(config);
notifier.send(user, 'Welcome!');`,
    why: 'A registry and a factory for one single thing. `email.send(user, "Welcome!")` does the same. Build the rest when SMS really comes.',
  },
  {
    ask: 'Why is this class hard to test?', options: ['I', 'DRY', 'D', 'KISS'], right: 'D',
    code: `class WelcomeService {
  async greet(user: User) {
    const weather = await fetch('https://weather.example/today');
    const text = (await weather.json()).text;
    return 'Hi ' + user.name + ', ' + text;
  }
}`,
    why: 'The important code is tied to a tool: the network. Let somebody hand in `weather: () => Promise<string>`, and the test gives it "sunny".',
  },
  {
    ask: 'Which principle is broken?', options: ['S', 'O', 'L', 'YAGNI'], right: 'S',
    code: `class Employee {
  calculatePay() { /* accounting */ }
  reportHours()  { /* human resources */ }
  saveToDb()     { /* database team */ }
}`,
    why: 'Three groups of people want changes in the same class. This is the original example of Robert C. Martin, who named the principle.',
  },
  {
    ask: 'The two functions look the same. Merge them?', options: ['DRY', 'KISS', 'S', 'D'], right: 'S',
    code: `// Shipping team: how heavy may a parcel be?
const parcelOk = (kg: number) => kg <= 30;

// Gym: what is the limit for beginners?
const beginnerOk = (kg: number) => kg <= 30;`,
    why: 'No! The same number by coincidence, but two owners. If the post changes its limit, the gym must not change. Single Responsibility keeps them apart; DRY is only about the same **knowledge**.',
  },
  {
    ask: 'Which principle would shrink this test?', options: ['I', 'O', 'YAGNI', 'L'], right: 'I',
    code: `// Under test: showName(user: UserService)
const fake: UserService = {
  getName: () => 'Ana',
  login: () => { throw 0; },   logout: () => { throw 0; },
  remove: () => { throw 0; },  export: () => { throw 0; },
};`,
    why: 'The function only needs `getName`. If it asks for `{ getName(): string }`, the fake has one line.',
  },
  {
    ask: 'It works. What would you say in a review?', options: ['KISS', 'O', 'D', 'L'], right: 'KISS',
    code: `const isEven = (n: number) =>
  !(+[...(n >>> 0).toString(2)].pop()!);`,
    why: '`n % 2 === 0`. Everybody can read it, and nobody has to check if the clever version is right.',
  },
];
