import type { ClassDiagram, RelationKind } from '../../../shared/components/diagrams/class-layout';
import type { FlowData } from '../../../shared/components/diagrams/flow-diagram.component';
import type { SequenceData } from '../../../shared/components/diagrams/sequence-diagram.component';

// ── The method ────────────────────────────────────────────────

export interface MethodStep { id: string; title: string; minutes: number; doThis: string; example: string; trap: string }

export const METHOD: MethodStep[] = [
  {
    id: 'ask', title: 'Ask', minutes: 5,
    doThis: 'Ask 4 to 6 questions. The best ones: **"What if it is full / empty / too late?"**, **"What will change often?"** and **"Can two people do it at the same time?"**',
    example: '"Can a motorcycle use a car spot?" · "How is the price calculated?" · "How many gates?"',
    trap: 'Drawing after 30 seconds. You will design the wrong thing very nicely.',
  },
  {
    id: 'rules', title: 'Write the rules', minutes: 3,
    doThis: 'Write 3 to 5 short rules, and a list "not now". Read both aloud and wait for a yes.',
    example: '"A spot holds one vehicle." · "A ticket works once." · Not now: payment by card.',
    trap: 'Keeping the limits in your head. Nobody can see that you left something out on purpose.',
  },
  {
    id: 'classes', title: 'Find the classes', minutes: 7,
    doThis: 'Underline **nouns** (things) and **verbs** (actions). Ask for each noun: does it remember something **and** follow a rule? Then it is a class. Only data? Then a simple type. Neither? Then leave it out.',
    example: 'Spot remembers who is parked and checks the size: a class. Floor only has a number: a field.',
    trap: 'A class for every noun. Ten empty classes are harder to read than three good ones.',
  },
  {
    id: 'draw', title: 'Draw', minutes: 8,
    doThis: 'Draw the boxes and connect them. Put an **interface** where you heard "this will change often" or where the outside world starts (bank, time, e-mail).',
    example: '`PricePlan` is an interface, because prices change. `Spot` is not, because a spot stays a spot.',
    trap: 'An interface for everything "just in case". See YAGNI.',
  },
  {
    id: 'walk', title: 'Walk through', minutes: 7,
    doThis: 'Take one normal case and one bad case and follow the calls with your finger. Every time you think "hm, who does this?" you found a missing method or class.',
    example: 'A car enters, stays 65 minutes, leaves. Then: the garage is full.',
    trap: 'Showing only the case where everything works.',
  },
  {
    id: 'code', title: 'Code, then change', minutes: 15,
    doThis: 'Write the most interesting class first. Then invent a change ("free on weekends") and count what you must edit. **Few edits = good design.**',
    example: 'Weekend price: one new class, zero edits. That is the proof.',
    trap: 'Starting with getters and constructors, and having no time left for the real rule.',
  },
];

export const METHOD_FLOW: FlowData = {
  colWidth: 166,
  nodes: METHOD.map((s, i) => ({ id: s.id, label: `${i + 1}. ${s.title.replace(/ (?=\w+$)/, '\n')}\n${s.minutes} min`, col: i, row: 0 })),
  edges: [
    { from: 'ask', to: 'rules' }, { from: 'rules', to: 'classes' }, { from: 'classes', to: 'draw' },
    { from: 'draw', to: 'walk' }, { from: 'walk', to: 'code' },
    { from: 'walk', to: 'rules', label: 'something is missing? go back', bend: -56 },
  ],
};

// ── High level or low level? ──────────────────────────────────

export const LEVELS = [
  { question: 'The question is …', high: 'Which **systems** do we need?', low: 'Which **classes** do we need?' },
  { question: 'Like building a house', high: 'Where are the kitchen, the bathroom, the stairs?', low: 'Where is the light switch, which way does the door open?' },
  { question: 'You draw', high: 'Services, databases, queues, caches', low: 'Classes, interfaces, methods, states' },
  { question: 'You talk about', high: 'Load, failures, cost, distance', low: 'Who knows what, who calls whom, what may change' },
  { question: 'Parking example', high: 'One server per city? What if the internet is down?', low: 'Who decides if a truck fits into a spot?' },
];

// ── Find the words ────────────────────────────────────────────

export interface Word { text: string; kind?: 'class' | 'interface' | 'data' | 'method' | 'nothing'; becomes?: string; why?: string }

export const WORD_TEXT: Word[] = [
  { text: 'A ' },
  { text: 'library', kind: 'class', becomes: 'class Library', why: 'The front desk. People talk to it, it puts the steps in order.' },
  { text: ' has many ' },
  { text: 'books', kind: 'data', becomes: 'type Book', why: 'Title and author. Only data, the same for every copy.' },
  { text: '. Of some books there are several ' },
  { text: 'copies', kind: 'class', becomes: 'class Copy', why: 'The important one! You do not borrow "Harry Potter", you borrow **one copy** of it. A copy remembers who has it.' },
  { text: '. A ' },
  { text: 'member', kind: 'class', becomes: 'class Member', why: 'Remembers the open loans and follows a rule: at most five.' },
  { text: ' can ' },
  { text: 'borrow', kind: 'method', becomes: 'library.borrow(member, book)', why: 'A verb becomes a method. It belongs to the class that can see everything it needs.' },
  { text: ' up to five of them for three ' },
  { text: 'weeks', kind: 'nothing', becomes: 'just a number', why: 'A value: `dueAt = now + 21 days`. No class needed.' },
  { text: '. Who ' },
  { text: 'returns', kind: 'method', becomes: 'library.giveBack(copy)', why: 'The second verb. Think about the bad case too: returned too late.' },
  { text: ' a book too late pays a ' },
  { text: 'fee', kind: 'interface', becomes: 'interface FeeRule', why: 'Money rules change often: per day, with a maximum, free for children. So: an interface.' },
  { text: '. The ' },
  { text: 'librarian', kind: 'nothing', becomes: 'nothing', why: 'A person who uses the system from outside. We store nothing about them, so no class.' },
  { text: ' ' },
  { text: 'reminds', kind: 'interface', becomes: 'interface Reminder', why: 'E-mail or SMS: the outside world. Put an interface there, so a test sends no real e-mail.' },
  { text: ' members one day before.' },
];

// ── The five lines of a class diagram ─────────────────────────

export interface RelationLesson { kind: RelationKind; name: string; say: string; life: string; test: string; diagram: ClassDiagram; code: string }

const pair = (a: string, b: string, kind: RelationKind, options: { label?: string; aMethods?: string[]; bMethods?: string[]; bKind?: 'interface' | 'abstract' } = {}): ClassDiagram => ({
  rows: [[{ id: b, kind: options.bKind, methods: options.bMethods }], [{ id: a, methods: options.aMethods }]],
  relations: [{ from: a, to: b, kind, label: options.label }],
});

export const RELATIONS: RelationLesson[] = [
  {
    kind: 'implements', name: 'Implements', say: 'HourlyPrice **keeps the promise of** PricePlan',
    life: 'The most useful line. The interface says **what**, the class says **how**.',
    test: 'Will there be a second version, or is it the outside world? Then use it.',
    diagram: pair('HourlyPrice', 'PricePlan', 'implements', { bKind: 'interface', bMethods: ['price(minutes)'], aMethods: ['price(minutes)'] }),
    code: `interface PricePlan {
  price(minutes: number): number;
}

class HourlyPrice implements PricePlan {
  price(minutes: number) {
    return Math.ceil(minutes / 60) * 200;
  }
}`,
  },
  {
    kind: 'extends', name: 'Extends', say: 'SavingsAccount **is an** Account',
    life: 'The child gets everything from the parent, also the things it does not want. The strongest connection, so use it least.',
    test: 'Can the child stand in for the parent **everywhere**? If you hesitate, use "has" instead.',
    diagram: pair('SavingsAccount', 'Account', 'extends', { bKind: 'abstract', bMethods: ['deposit(cents)', 'balance()'], aMethods: ['addInterest()'] }),
    code: `abstract class Account {
  protected cents = 0;
  deposit(cents: number) { this.cents += cents; }
  balance() { return this.cents; }
}

class SavingsAccount extends Account {
  addInterest() { this.cents += Math.round(this.cents * 0.02); }
}`,
  },
  {
    kind: 'owns', name: 'Is made of', say: 'An Order **is made of** Lines',
    life: 'The parts die with the whole. Delete the order and its lines are gone. (Official name: composition.)',
    test: 'Does the part make sense alone? No? Then the whole owns it.',
    diagram: { rows: [[{ id: 'Order', methods: ['addLine(sku, n)', 'total()'] }], [{ id: 'Line', fields: ['sku', 'quantity'] }]], relations: [{ from: 'Order', to: 'Line', kind: 'owns', label: 'many' }] },
    code: `class Order {
  // Created in here, never handed in from outside.
  private readonly lines: Line[] = [];

  addLine(sku: string, quantity: number) {
    this.lines.push(new Line(sku, quantity));
  }
}`,
  },
  {
    kind: 'has', name: 'Has', say: 'A Team **has** Players',
    life: 'Both live on their own. The team can end; the players stay. (Official name: aggregation.)',
    test: 'Was it handed in from outside? Then it is "has".',
    diagram: { rows: [[{ id: 'Team', methods: ['join(player)'] }], [{ id: 'Player', fields: ['name'] }]], relations: [{ from: 'Team', to: 'Player', kind: 'has', label: '11' }] },
    code: `class Team {
  // The players existed before and will exist after.
  constructor(private readonly players: Player[]) {}

  join(player: Player) { this.players.push(player); }
}`,
  },
  {
    kind: 'uses', name: 'Uses', say: 'Invoice **uses** a Printer for a moment',
    life: 'The weakest connection: it arrives as a parameter and is forgotten afterwards.',
    test: 'Is it saved in a field? No? Then it only "uses" it.',
    diagram: { rows: [[{ id: 'Invoice', methods: ['printOn(printer)'] }], [{ id: 'Printer', kind: 'interface', methods: ['print(text)'] }]], relations: [{ from: 'Invoice', to: 'Printer', kind: 'uses' }] },
    code: `class Invoice {
  // Not saved anywhere: used and forgotten.
  printOn(printer: Printer) {
    printer.print(this.asText());
  }
}`,
  },
];

// ── Which picture do I need? ──────────────────────────────────

export const CLASS_SAMPLE: ClassDiagram = {
  rows: [[
    { id: 'Coffee', fields: ['size', 'cents'], methods: ['price()'], note: 'Top: the **name**. Middle: what it **remembers**. Bottom: what it **can do**.' },
    { id: 'CoffeeBar', fields: ['orders'], methods: ['order(coffee)', 'nextOrder()'], note: 'The small filled diamond sits at the owner: the bar is made of orders.' },
  ]],
  relations: [{ from: 'CoffeeBar', to: 'Coffee', kind: 'owns', label: 'many' }],
};

export const SEQUENCE_SAMPLE: SequenceData = {
  actors: [{ id: 'g', name: 'Guest', person: true }, { id: 'b', name: 'CoffeeBar' }, { id: 'm', name: 'Machine' }],
  steps: [
    { from: 'g', to: 'b', text: 'order("latte")', explain: 'A solid arrow is a call: somebody wants something.' },
    { from: 'b', to: 'm', text: 'brew("latte")', explain: 'The bar asks the machine. The guest does not know about this.' },
    { from: 'm', to: 'b', text: 'cup', kind: 'answer', explain: 'A dashed arrow is the answer.' },
    { from: 'b', to: 'g', text: 'here you are', kind: 'answer', explain: 'Lower means later. There is no other clock in this picture.' },
  ],
};

export const STATE_SAMPLE: FlowData = {
  colWidth: 150,
  nodes: [
    { id: 's', label: '', col: -0.6, row: 0, kind: 'start' }, { id: 'o', label: 'Ordered', col: 0, row: 0, kind: 'state' },
    { id: 'b', label: 'Brewing', col: 1, row: 0, kind: 'state' }, { id: 'd', label: 'Done', col: 2, row: 0, kind: 'end' }, { id: 'c', label: 'Cancelled', col: 0, row: 1, kind: 'bad' },
  ],
  edges: [{ from: 's', to: 'o' }, { from: 'o', to: 'b', label: 'start' }, { from: 'b', to: 'd', label: 'ready' }, { from: 'o', to: 'c', label: 'cancel' }],
};

// ── Practice ──────────────────────────────────────────────────

export interface Exercise { title: string; level: 'Easy' | 'Medium' | 'Hard'; task: string; like: { id: string; title: string }; hints: string[] }

export const EXERCISES: Exercise[] = [
  {
    title: 'Library', level: 'Easy', like: { id: 'parking-lot', title: 'Parking lot' },
    task: 'Members borrow up to five books for three weeks. Late returns cost a fee.',
    hints: ['There is a difference between a **book** (title, author) and a **copy** on the shelf.', 'The fee rule will change: `interface FeeRule`.', 'Bad cases: all copies are out, the member already has five, the member still owes a fee.'],
  },
  {
    title: 'Tic-tac-toe', level: 'Easy', like: { id: 'vending-machine', title: 'Vending machine' },
    task: 'Two players, a 3 × 3 board, three in a row wins. One player can be the computer.',
    hints: ['`Board` knows the fields and who has won. `Game` knows whose turn it is.', '`interface Player { nextMove(board) }` with `HumanPlayer` and `ComputerPlayer`.', 'Extra question: what must change for a 10 × 10 board with five in a row? If the answer is "two numbers", your design is good.'],
  },
  {
    title: 'Notification service', level: 'Medium', like: { id: 'parking-lot', title: 'Parking lot' },
    task: 'Send messages by e-mail, SMS or push. Users choose what they want. Failed messages are tried again.',
    hints: ['`interface Channel { send(user, message) }`, one class per channel.', 'Trying again is the same for every channel: a wrapper `WithRetry(channel)` (Decorator).', 'One broken channel must not stop the others.', 'Trying again can send twice. Give each message an id and remember it.'],
  },
  {
    title: 'Rate limiter', level: 'Medium', like: { id: 'lru-cache', title: 'LRU cache' },
    task: 'Each user may send 100 requests per minute. Everything above is refused.',
    hints: ['One small object per user, in a `Map`.', 'Simple rule: count per minute. Problem: 100 at 10:00:59 and 100 at 10:01:00. A **token bucket** solves it.', 'The time comes in from outside, so you can test it.', 'Users who never come back: how do they leave the Map?'],
  },
  {
    title: 'Cash machine (ATM)', level: 'Medium', like: { id: 'vending-machine', title: 'Vending machine' },
    task: 'Insert a card, type the PIN, choose an amount, take the money. Three wrong PINs block the card.',
    hints: ['States: waiting, card inserted, PIN ok, paying out.', 'Which banknotes? The same puzzle as `CoinBox`.', 'The hardest question: the account was charged, but the notes got stuck. What now?'],
  },
  {
    title: 'Hotel booking', level: 'Hard', like: { id: 'seat-booking', title: 'Cinema seats' },
    task: 'Guests book a room type for several nights. The hotel may never be overbooked.',
    hints: ['The guest books a **type** (double room), not room 204. The room number comes at check-in.', 'Count per type **and night**. Three nights are three counters, all or nothing.', 'The check-out day is free again for the next guest.'],
  },
  {
    title: 'Chess', level: 'Hard', like: { id: 'elevator', title: 'Elevator' },
    task: 'A board, two players, all pieces with their own moves. Detect check.',
    hints: ['Here subclasses make sense: every piece really **behaves** differently. `abstract moves(board, from)`.', 'A piece knows how it moves. Only `Game` knows if the own king would be in danger.', 'Taking back a move: save each move as an object (Command).'],
  },
  {
    title: 'Food delivery', level: 'Hard', like: { id: 'inventory-order', title: 'Inventory Hub order' },
    task: 'Guests order, restaurants cook, riders deliver. Everybody sees the current status.',
    hints: ['Draw the life of the order first. Who may press which button in which status?', 'Choosing a rider: an interface, like the elevator `Dispatcher`.', 'Two riders accept the same order: the cinema seat again.', 'Showing the status live: Observer.'],
  },
];

export const CHECKLIST = [
  'Every rule has exactly one home. You can point at it.',
  'Each class can be described in one sentence without "and".',
  'An interface exists only where something changes or where the outside world starts.',
  'You followed one normal case and one bad case through the picture.',
  'You said what happens when two people do it at the same time.',
  'You invented a change and counted the edits.',
];
