import { EXAMPLE_CODE } from './example-code.generated';
import type { LldExample } from './types';

export const SPLIT_EXPENSES: LldExample = {
  id: 'split-expenses', icon: '🧾', title: 'Sharing expenses', level: 'Medium',
  trains: 'Swapping a calculation rule, and handling money without losing a cent',
  problem: 'Friends travel together. One pays the hotel, another one the dinner. Split each bill, show who owes how much, and tell them who pays whom at the end. (Known from apps like Splitwise.)',
  questions: [
    { ask: 'Is every bill split equally?', answer: 'No: equally, by percent, or with exact amounts.', why: 'Three versions of the same job. That is the signal for an interface.' },
    { ask: 'What happens to 1.00 split by three?', answer: 'Somebody pays one cent more.', why: 'You need a rule for the leftover cents. Otherwise money disappears.' },
    { ask: 'Does everybody pay everybody back?', answer: 'No, as few payments as possible.', why: 'So only the final balance of each person counts, not every single bill.' },
    { ask: 'More than one currency?', answer: 'Not now.', why: 'It changes a lot. Good to ask, good to leave out.' },
  ],
  rules: ['The shares of a bill add up to exactly the bill.', 'All balances together are always zero.', 'Only members of the group can be in a bill.'],
  notNow: ['Several currencies', 'Photos of the bill', 'Sending reminders'],
  words: [
    { word: 'bill', becomes: 'class Expense', why: 'Who paid, how much, split by which rule.' },
    { word: 'split', becomes: 'interface SplitRule', why: 'Same question, different answers: equal, percent, exact.' },
    { word: 'friends', becomes: 'class Group', why: 'Holds the list of bills and answers the questions about it.' },
    { word: 'owes', becomes: 'a calculation', why: 'Not saved anywhere! It is calculated from the bills, so it can never be out of date.' },
    { word: 'friend', becomes: 'just a name', why: 'A person has no behaviour here, so no class yet.' },
  ],
  diagram: {
    rows: [
      [{ id: 'Group', fields: ['members', 'expenses'], methods: ['add(expense)', 'balances(): Amounts', 'settleUp(): Payment[]'], note: 'Stores only the bills. Balances and payments are calculated each time.' }],
      [
        { id: 'Expense', fields: ['title, paidBy, cents', 'shares'], note: 'Calculates its shares once, when it is created. From then on it never changes.' },
        { id: 'Payment', kind: 'interface', fields: ['from, to, cents'], note: 'One line of the result: "Ben pays Ana 60.00".' },
      ],
      [{ id: 'SplitRule', kind: 'interface', methods: ['split(cents): Amounts'], note: 'A promise: "the shares always add up to exactly the amount".' }],
      [
        { id: 'EqualSplit', fields: ['people'], note: 'The leftover cents go to the first people in the list.' },
        { id: 'PercentSplit', fields: ['percents'], note: 'Checks that the percentages add up to 100.' },
        { id: 'ExactSplit', fields: ['amounts'], note: 'Checks that the amounts add up to the bill.' },
      ],
    ],
    relations: [
      { from: 'Group', to: 'Expense', kind: 'owns', label: 'many' },
      { from: 'Group', to: 'Payment', kind: 'uses', label: 'creates' },
      { from: 'Expense', to: 'SplitRule', kind: 'has' },
      { from: 'EqualSplit', to: 'SplitRule', kind: 'implements' },
      { from: 'PercentSplit', to: 'SplitRule', kind: 'implements' },
      { from: 'ExactSplit', to: 'SplitRule', kind: 'implements' },
    ],
  },
  diagramTip: '`Group` and `Expense` do not know that "percent" exists. They only know the promise `SplitRule`.',
  flow: {
    title: 'Hotel for 300, then "who pays whom?"',
    data: {
      actors: [{ id: 'u', name: 'Ana', person: true }, { id: 'e', name: 'Expense' }, { id: 'r', name: 'EqualSplit' }, { id: 'g', name: 'Group' }],
      steps: [
        { from: 'u', to: 'e', text: 'new Expense("Hotel", 300.00)', explain: 'Ana paid the hotel for three people. The rule is handed over together with the bill.' },
        { from: 'e', to: 'r', text: 'split(30000)', explain: 'The bill asks its rule. It does not matter which rule it is.' },
        { from: 'r', to: 'e', text: '100.00 each', kind: 'answer', explain: 'Together exactly 300.00. With 100.00 for three people it would be 33.34 + 33.33 + 33.33.' },
        { from: 'u', to: 'g', text: 'add(expense)', explain: 'The group checks that everybody in the bill is a member.' },
        { from: 'u', to: 'g', text: 'settleUp()', explain: 'At the end of the trip.' },
        { from: 'g', to: 'g', text: 'balances()', explain: 'Goes through all bills: Ana +200, Ben −100, Cem −100. Together zero.' },
        { from: 'g', to: 'u', text: 'Ben → Ana 100, Cem → Ana 100', kind: 'answer', explain: 'The one who owes most pays the one who gets most. Repeat until all are at zero.' },
      ],
    },
  },
  code: [{ title: 'split-expenses.ts', text: EXAMPLE_CODE['split-expenses'] }],
  ideas: [
    { name: 'Strategy', where: '`SplitRule`: one promise, three calculations.', link: { path: '/design-patterns', id: 'strategy' } },
    { name: 'Liskov Substitution', where: 'Each rule keeps the promise "adds up exactly", so `Expense` never checks which one it has.', link: { path: '/solid', id: 'L' } },
    { name: 'DRY', where: 'Equal and percent share one function, `shareOut`. The leftover-cent rule exists once.', link: { path: '/solid', id: 'DRY' } },
    { name: 'One source of truth', where: 'Only bills are stored. Balances are calculated.' },
  ],
  decisions: [
    { question: 'Save balances or calculate them?', chosen: 'Calculate', instead: 'Update a number after each bill', why: 'A saved balance can be wrong after a crash or an edit. With thousands of bills you can still add a saved copy later.' },
    { question: 'How to store money?', chosen: 'Whole cents', instead: 'Decimal numbers', why: '`0.1 + 0.2` gives `0.30000000000000004` in JavaScript.' },
    { question: 'Is the list of payments the shortest possible?', chosen: 'Good: at most people − 1', instead: 'The perfect solution', why: 'The perfect one needs to try out all combinations, which gets slow very quickly. Say this in an interview; it shows that you thought about it.' },
  ],
  whatIf: [
    { change: 'Split by shares: 2 parts for a couple, 1 for a single', answer: '`SharesSplit implements SplitRule`. It can use `shareOut` as it is.', touches: '1 new class, 0 edits' },
    { change: 'Somebody pays back part of it', answer: 'Save the payment like a bill: Ben paid 50.00, and the share belongs to Ana. The calculation stays the same.', touches: 'Nothing' },
    { change: 'A bill was wrong', answer: 'Remove it and add a new one. Because balances are calculated, everything is right again at once.', touches: '1 method in Group' },
    { change: 'Several currencies', answer: 'Keep one balance per currency. Never add euros and dollars in one number.', touches: 'Expense, Group' },
  ],
  mistakes: [
    'Rounding each share by itself: 33.33 × 3 = 99.99. One cent is gone.',
    'A `type` field with `if (type === "percent")` inside of `Expense`.',
    'Saving "Ben owes Ana 5.00" after each bill. After 50 bills nobody can check it any more.',
  ],
};
