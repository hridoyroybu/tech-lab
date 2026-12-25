import type { Pattern } from './types';

export const CREATIONAL: Pattern[] = [
  {
    id: 'singleton', name: 'Singleton', category: 'Creational', icon: '1️⃣',
    plain: 'There is exactly one, and everybody gets the same one.',
    official: 'Ensure a class has only one instance, and provide a global point of access to it.',
    picture: 'An office with one printer. Wherever you press "print", your page lands in the same queue.',
    problem: 'Two parts of the program need the **same** thing: a print queue, a pool of database connections, the settings. If each part creates its own, they do not know about each other.',
    without: {
      title: 'Everybody makes their own', marks: [2, 6],
      code: `class ReportPage {
  private queue = new PrinterQueue();     // queue number 1
  print() { this.queue.add('report'); }
}
class InvoicePage {
  private queue = new PrinterQueue();     // queue number 2
  print() { this.queue.add('invoice'); }
}
// Two queues, one printer. Both start to print at the same time.`,
      pain: 'With a database pool this is worse: 20 classes × 10 connections = 200 connections, and the database says no.',
    },
    withTitle: 'One queue for all', marks: ['private static one', 'private constructor', 'PrinterQueue.one ??='],
    solved: 'The constructor is private, so `PrinterQueue.get()` is the only way in. It creates the queue on the first call and returns the same one afterwards.',
    diagram: {
      rows: [
        [{ id: 'ReportPage' }, { id: 'InvoicePage' }],
        [{ id: 'PrinterQueue', fields: ['static one', 'jobs'], methods: ['static get()', 'add(job)'], note: 'Keeps the only object of itself in `one`.' }],
      ],
      relations: [{ from: 'ReportPage', to: 'PrinterQueue', kind: 'uses' }, { from: 'InvoicePage', to: 'PrinterQueue', kind: 'uses' }],
    },
    use: ['Something that really exists once: a connection pool, a queue, the settings.', 'Better: let the framework keep the single object and hand it to your constructor.'],
    avoid: ['As a comfortable global variable. Anybody can change it from anywhere, and nobody sees it in the constructor.', 'When tests need a fresh one each time: the old data is still inside.'],
    known: ['Angular services with `providedIn: "root"`', 'Every provider in NestJS', 'A Node.js module: `import` gives everybody the same object'],
    here: {
      file: 'frontend/src/core/theme/theme.service.ts',
      code: `@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<ThemeMode>(this.readThemeCookie());`,
      text: 'There is one light/dark setting for the whole app, so there is one `ThemeService`. There is no `get()` method: Angular makes sure that everybody gets the same object. This is how you do it today.',
    },
    principle: { id: 'D', text: 'The classic `PrinterQueue.get()` **breaks** Dependency Inversion, because the class picks its tool by itself. Letting the framework hand it in gives you "only one" without this problem.' },
    interview: { q: 'Why do many people call Singleton an anti-pattern?', a: '"Not because of the single object, but because of the global access. A hidden `X.get()` inside a method cannot be replaced in a test, and the state survives from one test to the next. I create one object at the start and pass it in. And I remember: one per **process**. With three servers there are three."' },
  },
  {
    id: 'factory', name: 'Factory Method', category: 'Creational', icon: '🏭',
    plain: 'Ask for what you need; somebody else decides which class it is.',
    official: 'Define an interface for creating an object, but let subclasses decide which class to instantiate.',
    picture: 'You order "a taxi for five people". The office decides which car comes. You do not choose the licence plate.',
    problem: 'The decision **"which class?"** depends on something: a setting, the user, the file type. When this decision is written in many places, every new class means a search through the whole program.',
    without: {
      title: 'The decision is copied everywhere', marks: [3, 4, 10],
      code: `function sendWelcome(user: User) {
  let notifier;
  if (user.wants === 'email') notifier = new EmailNotifier(user.email);
  else if (user.wants === 'sms') notifier = new SmsNotifier(user.phone);
  notifier!.send('Welcome!');        // crashes for "nothing"
}

function sendReceipt(user: User) {
  // the same decision again, a bit different …
  const n = user.phone ? new SmsNotifier(user.phone) : new EmailNotifier(user.email);
  n.send('Your receipt');            // ignores what the user wants!
}`,
      pain: 'The copies are already different. And both forgot the user who wants no messages.',
    },
    withTitle: 'One place decides', marks: ['export function notifierFor', 'return new EmailNotifier', 'return new SmsNotifier', 'return new NoNotifier', 'notifierFor(user).send('],
    solved: 'The rule exists once. The others say `notifierFor(user).send(…)` and do not care what comes back. "Nothing" became a class too, so nobody needs an `if`.',
    diagram: {
      rows: [
        [{ id: 'welcome', name: 'welcome()', note: 'Only knows `Notifier`.' }, { id: 'notifierFor', name: 'notifierFor()', note: 'The factory. Knows all the classes and the rule.' }],
        [{ id: 'Notifier', kind: 'interface', methods: ['send(text)'] }],
        [{ id: 'EmailNotifier' }, { id: 'SmsNotifier' }, { id: 'NoNotifier', note: 'A "null object": does nothing, so nobody has to check.' }],
      ],
      relations: [
        { from: 'welcome', to: 'notifierFor', kind: 'uses' }, { from: 'welcome', to: 'Notifier', kind: 'uses' },
        { from: 'notifierFor', to: 'Notifier', kind: 'uses', label: 'creates' },
        { from: 'EmailNotifier', to: 'Notifier', kind: 'implements' }, { from: 'SmsNotifier', to: 'Notifier', kind: 'implements' }, { from: 'NoNotifier', to: 'Notifier', kind: 'implements' },
      ],
    },
    use: ['Which class you need is only known while the program runs.', 'Creating the object takes several steps that nobody wants to repeat.'],
    avoid: ['There is only one class. Then `new` is fine.', 'The factory only passes its parameters on to `new`.'],
    known: ['`document.createElement("button")` gives you the right class', 'Angular: `{ provide: X, useFactory: … }`', '`z.string()`, `express.Router()`'],
    here: {
      file: 'inventory-hub/src/app.module.ts',
      code: `    { provide: AppConfig, useFactory: () => new AppConfig() },
    { provide: APP_PIPE, useFactory: createValidationPipe },`,
      text: 'NestJS calls these functions when it needs the object. `createValidationPipe` is a small factory: nobody else has to know which four settings the input check needs.',
    },
    principle: { id: 'O', text: 'Callers do not change when a new kind is added. Only the factory does.' },
    interview: { q: 'Factory function, Factory Method, Abstract Factory?', a: '"A **factory function** is a function that chooses a class; that is what I use most. The **Factory Method** in the book is a method that child classes override to create a different object. An **Abstract Factory** creates a whole matching family, for example buttons and menus for Windows or for Mac."' },
  },
  {
    id: 'builder', name: 'Builder', category: 'Creational', icon: '🔨',
    plain: 'Create a complicated object step by step, with readable steps.',
    official: 'Separate the construction of a complex object from its representation.',
    picture: 'Ordering a sandwich: "wheat bread, cheese, no onions, done". You say only what matters to you, and at the end you get one finished sandwich.',
    problem: 'An object has many optional parts, and some combinations are wrong. A constructor with nine parameters is impossible to read. And text glued together by hand is dangerous when it becomes SQL.',
    without: {
      title: 'Glued together by hand', marks: [3, 4, 5],
      code: `function findOrders(status?: string, min?: number, limit?: number) {
  let sql = 'SELECT * FROM orders';
  if (status) sql += " WHERE status = '" + status + "'";   // SQL injection!
  if (min) sql += ' WHERE total > ' + min;                 // second WHERE: broken
  if (limit) sql += ' LIMIT ' + limit;
  return sql;
}

findOrders(undefined, undefined, 25);    // what was the third one again?`,
      pain: 'Every combination is a new chance for a mistake. With a status **and** a minimum, the SQL is broken.',
    },
    withTitle: 'Step by step, checked at the end', marks: ['this.values.push(value)', 'return this;                                          //', 'if (this.max > 500)'],
    solved: '`new SelectBuilder("orders").where("status", "=", "paid").limit(25).build()` reads like a sentence. The rules (one `WHERE`, values never in the text, at most 500 rows) are in one place.',
    diagram: {
      rows: [[
        { id: 'OrderSearch', note: 'Says what it wants, step by step.' },
        { id: 'SelectBuilder', fields: ['conditions', 'values'], methods: ['where(…): this', 'newestFirst(): this', 'limit(n): this', 'build(): Query'], note: 'Collects the parts. Each step returns itself, so you can go on.' },
        { id: 'Query', kind: 'interface', fields: ['sql', 'values'], note: 'The finished result.' },
      ]],
      relations: [{ from: 'OrderSearch', to: 'SelectBuilder', kind: 'uses' }, { from: 'SelectBuilder', to: 'Query', kind: 'uses', label: 'creates' }],
    },
    use: ['Many optional parts, or parts that depend on each other.', 'Test data: `anOrder().withLines(3).shipped().build()`.'],
    avoid: ['A few simple options. In TypeScript, an object with names is enough: `search({ status: "paid", limit: 25 })`.', 'The object is fine half-finished, so nothing must be checked at the end.'],
    known: ['TypeORM, Knex: `.where().orderBy().limit()`', 'Angular `FormBuilder`, `HttpParams`', '`new URL()` with `searchParams.set()`'],
    here: {
      file: 'inventory-hub/src/orders/order-search.ts',
      code: `    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.priority) qb.andWhere('o.priority = :priority', { priority: query.priority });
    if (query.regionId) qb.andWhere('o.regionId = :regionId', { regionId: query.regionId });`,
      text: 'The order list in Inventory Hub has eight optional filters. Each one is a single line. The builder writes `WHERE` and `AND` in the right places and keeps the values away from the SQL text.',
    },
    principle: { id: 'KISS', text: 'A builder is worth it only if **using** the object becomes simpler. For three options, an object with names is the simpler way.' },
    interview: { q: 'Builder or a plain options object?', a: '"In TypeScript I start with an options object, because it already has names and optional fields. I take a builder when steps depend on each other, when parts are added in loops and ifs, or when I must check the whole thing before it is used."' },
  },
  {
    id: 'prototype', name: 'Prototype', category: 'Creational', icon: '🧬',
    plain: 'Make a new object by copying a finished one.',
    official: 'Specify the kinds of objects to create using a prototypical instance, and create new objects by copying this prototype.',
    picture: 'You do not design every invitation from zero. You take last year\'s file, "save as", and change the date.',
    problem: 'Setting up an object takes work: many settings, or data from a database. You need twenty that are **almost the same**. The danger is in the copy: some things are copied, others are still shared.',
    without: {
      title: 'A copy that is not a copy', marks: [2, 5],
      code: `const party = createInvitation();        // title, style, guests …
const work = { ...party };               // copies only the first level

work.title = 'Office party';
work.guests.push('My boss');

party.guests;   // [ …, 'My boss' ]  Your private party has a new guest.`,
      pain: '`{ ...party }` copies the title, but `guests` is an address of a list. Now two objects have the same address.',
    },
    withTitle: 'The object copies itself', marks: ['copy.guests = [', 'copy.style = {'],
    solved: 'Only the class knows which parts must be copied deeply and which can be shared. So the method `clone()` belongs inside, and everybody who copies does it correctly.',
    diagram: {
      rows: [[
        { id: 'Editor', name: 'Your code' },
        { id: 'Invitation', fields: ['title', 'guests', 'style'], methods: ['clone(): Invitation'], note: 'Knows best how to copy itself.' },
        { id: 'copy', name: 'a second Invitation', fields: ['own title', 'own guests', 'own style'], note: 'The same content, but nothing is shared with the first one.' },
      ]],
      relations: [{ from: 'Editor', to: 'Invitation', kind: 'uses' }, { from: 'Invitation', to: 'copy', kind: 'uses', label: 'creates' }],
    },
    use: ['Objects that are expensive to prepare, and you need variations.', 'You want to try something with a copy and keep the original safe.'],
    avoid: ['Simple data without methods: `structuredClone(data)` does it in one line.', 'Objects that hold a connection, a file or a timer. These cannot be copied.'],
    known: ['`structuredClone()`', '`request.clone()` in the browser', 'Git branches and "duplicate" buttons, the same idea'],
    here: {
      file: 'inventory-hub/src/orders/order-search.ts',
      code: `      const filtered = this.filter(em.createQueryBuilder(Order, 'o'), query, regionIds);
      const [total, rows] = await Promise.all([filtered.clone().getCount(), this.page(filtered.clone(), query).getMany()]);`,
      text: 'One prepared query with all filters is needed twice: to count and to read one page. `this.page()` adds a limit to its copy. Without `clone()`, the limit would be in the count too, and the total would be wrong.',
    },
    principle: { id: 'DRY', text: 'The set-up, and the knowledge of how to copy it correctly, exist once.' },
    interview: { q: 'Shallow copy or deep copy?', a: '"A shallow copy copies the first level. Lists and objects inside are still shared. A deep copy copies everything. `{ ...x }` is shallow, `structuredClone(x)` is deep but loses the methods of classes. When I never change objects but create new ones, shallow is enough."' },
  },
];
