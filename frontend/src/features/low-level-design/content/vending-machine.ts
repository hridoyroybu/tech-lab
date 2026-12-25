import { EXAMPLE_CODE } from './example-code.generated';
import type { LldExample } from './types';

export const VENDING_MACHINE: LldExample = {
  id: 'vending-machine', icon: '🥤', title: 'Vending machine', level: 'Warm-up',
  trains: 'Things that behave differently depending on their state',
  problem: 'A machine sells drinks and snacks. People insert coins, choose a product and get the product plus change. They can cancel and get their money back.',
  questions: [
    { ask: 'What if somebody presses a product without paying?', answer: 'Show "please insert a coin".', why: 'The same button does different things at different moments. That is the signal for **states**.' },
    { ask: 'What if the machine has no coins for change?', answer: 'Do not sell. Ask for the exact amount.', why: 'So change must be checked **before** the product drops, not after.' },
    { ask: 'Can it be out of service?', answer: 'Yes, a technician can switch it off.', why: 'A third state, where every button does nothing.' },
    { ask: 'Cards or only coins?', answer: 'Only coins for now.', why: 'Write it down under "not now" and move on.' },
  ],
  rules: ['No product without enough money.', 'Change is exact, or nothing is sold.', 'Cancel returns all the money.', 'Out of service: every button is refused.'],
  notNow: ['Paying by card', 'Ordering refills automatically'],
  words: [
    { word: 'machine', becomes: 'class VendingMachine', why: 'Has the buttons. Passes each button on to the current state.' },
    { word: 'product', becomes: 'interface Product', why: 'Data: code, name, price, stock.' },
    { word: 'coins', becomes: 'class CoinBox', why: 'Giving change is a small puzzle. It deserves its own class and its own tests.' },
    { word: 'before / after paying', becomes: 'Waiting, HasMoney', why: 'Not in the text as a noun. You find states by asking "does this button always do the same?"' },
    { word: 'customer', becomes: 'nothing', why: 'The customer is outside of the machine. We store nothing about them.' },
  ],
  diagram: {
    rows: [
      [
        { id: 'Product', kind: 'interface', fields: ['code, name', 'cents', 'stock'], note: 'What is on the shelf.' },
        { id: 'VendingMachine', fields: ['paid', 'state'], methods: ['insert(coin)', 'choose(code)', 'cancel()', 'setOutOfService()'], note: 'Has no `if (state === …)`. Each button is one line: ask the current state.' },
        { id: 'CoinBox', methods: ['add(coin)', 'take(cents): coins'], note: 'Finds coins that add up to the exact change, or says that it is impossible.' },
      ],
      [{ id: 'MachineState', kind: 'interface', methods: ['insert(machine, coin)', 'choose(machine, code)', 'cancel(machine)'], note: 'The same three buttons as the machine. Every state answers what they do right now.' }],
      [
        { id: 'Waiting', note: 'Nobody has paid yet. Only `insert` does something.' },
        { id: 'HasMoney', note: 'The only state that can sell. All selling rules are together in this class.' },
        { id: 'OutOfService', note: 'Refuses everything and returns the coin.' },
      ],
    ],
    relations: [
      { from: 'VendingMachine', to: 'Product', kind: 'owns', label: 'many' },
      { from: 'VendingMachine', to: 'CoinBox', kind: 'owns' },
      { from: 'VendingMachine', to: 'MachineState', kind: 'has', label: 'current state' },
      { from: 'Waiting', to: 'MachineState', kind: 'implements' },
      { from: 'HasMoney', to: 'MachineState', kind: 'implements' },
      { from: 'OutOfService', to: 'MachineState', kind: 'implements' },
    ],
  },
  diagramTip: 'The machine and the interface have the same buttons. That is the sign of the State pattern.',
  flow: {
    title: 'Buying a water for 1.40 with a 2.00 coin',
    data: {
      actors: [{ id: 'c', name: 'Customer', person: true }, { id: 'm', name: 'VendingMachine' }, { id: 'w', name: 'Waiting' }, { id: 'h', name: 'HasMoney' }, { id: 'b', name: 'CoinBox' }],
      steps: [
        { from: 'c', to: 'm', text: 'insert(200)', explain: 'The customer puts in a 2.00 coin.' },
        { from: 'm', to: 'w', text: 'insert(machine, 200)', explain: 'The machine does not decide anything. It asks its current state, `Waiting`.' },
        { from: 'w', to: 'm', text: 'become(HasMoney)', explain: 'The state keeps the coin and puts the next state in its own place.' },
        { from: 'c', to: 'm', text: 'choose("A1")', explain: 'The same machine, but a different object answers now.' },
        { from: 'm', to: 'h', text: 'choose(machine, "A1")', explain: '`HasMoney` checks: is it in stock? Is 2.00 enough for 1.40?' },
        { from: 'h', to: 'b', text: 'take(60)', explain: 'Change first. If this is impossible, nothing is sold and the money stays safe.' },
        { from: 'b', to: 'h', text: '[20, 20, 20]', kind: 'answer', explain: 'There was no 10 coin, so 50 + 10 did not work. Three 20s did.' },
        { from: 'h', to: 'm', text: 'finish()', explain: 'Stock goes down by one, paid goes to 0, the state is `Waiting` again.' },
        { from: 'm', to: 'c', text: 'water + 0.60', kind: 'answer', explain: 'The next customer finds a clean machine.' },
      ],
    },
  },
  states: {
    title: 'The life of the machine',
    text: 'Use the machine above and watch the purple box move. A missing arrow is also information: from "waiting" there is no way to get a product.',
    data: {
      colWidth: 210, rowHeight: 120,
      nodes: [
        { id: 'start', label: '', col: -0.75, row: 0, kind: 'start' },
        { id: 'waiting', label: 'Waiting', col: 0, row: 0, kind: 'state' },
        { id: 'has-money', label: 'Has money', col: 1.5, row: 0, kind: 'state' },
        { id: 'out-of-service', label: 'Out of service', col: 0.75, row: 1.2, kind: 'state' },
      ],
      edges: [
        { from: 'start', to: 'waiting' },
        { from: 'waiting', to: 'has-money', label: 'insert coin', bend: -18 },
        { from: 'has-money', to: 'waiting', label: 'sold / cancelled', bend: -18 },
        { from: 'has-money', to: 'has-money', label: 'insert coin' },
        { from: 'waiting', to: 'out-of-service', label: 'switch off', bend: -14 },
        { from: 'out-of-service', to: 'waiting', label: 'repaired', bend: -14 },
        { from: 'has-money', to: 'out-of-service', label: 'switch off, money back' },
      ],
    },
  },
  code: [{ title: 'vending-machine.ts', text: EXAMPLE_CODE['vending-machine'] }],
  ideas: [
    { name: 'State', where: 'One class per state; the machine only passes the button on.', link: { path: '/design-patterns', id: 'state' } },
    { name: 'Open / Closed', where: 'A new state is a new class. The old ones stay as they are.', link: { path: '/solid', id: 'O' } },
    { name: 'Single Responsibility', where: '`CoinBox` knows coins, `HasMoney` knows selling.', link: { path: '/solid', id: 'S' } },
  ],
  decisions: [
    { question: 'States as classes or as a status word?', chosen: 'Classes', instead: '`switch (status)` in each method', why: 'Every button behaves differently in every state. With 3 buttons × 3 states, a switch in each method is 9 branches spread over the file.' },
    { question: 'When is a status word better?', chosen: 'A word + a small table', instead: 'A class per status', why: 'If only "allowed or not" changes, as with an order, a table is simpler. The Inventory Hub example does it that way.' },
    { question: 'How to find the change?', chosen: 'Try out combinations', instead: 'Always take the biggest coin', why: 'Biggest first fails for 60 with coins 50, 20, 20, 20: it takes 50 and then misses a 10.' },
  ],
  whatIf: [
    { change: 'Pay by card', answer: 'Add a state `WaitingForCard`. The card reader sits behind an interface, so tests can use a fake one.', touches: '1 state, 1 interface, 1 new button' },
    { change: 'The product gets stuck', answer: 'Ask a sensor before you finish the sale: new state `Dispensing`. It ends in "sold" or in "money back".', touches: '1 new state, HasMoney' },
    { change: 'Happy hour: 20% off', answer: 'A price rule behind an interface, like `PricePlan` in the parking lot.', touches: '1 new class, HasMoney' },
  ],
  mistakes: [
    'Flags like `hasPaid`, `isBroken`, `isDispensing`. Three flags make 8 combinations, and most of them make no sense.',
    'Dropping the product first and then finding out that there is no change.',
    'Money as `1.40` instead of 140 cents. In JavaScript `0.1 + 0.2` is not exactly `0.3`.',
  ],
};
