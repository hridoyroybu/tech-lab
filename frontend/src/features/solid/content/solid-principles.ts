import type { Principle } from './types';

export const SOLID: Principle[] = [
  // ── S ─────────────────────────────────────────────────────
  {
    id: 'S', letter: 'S', name: 'Single Responsibility',
    plain: 'One class, one reason to change.',
    official: 'A module should be responsible to one, and only one, actor.',
    picture: 'In a small restaurant one person cooks, serves and does the bookkeeping. It works until the new tax rules come: now the cook must learn them, and the soup burns.',
    why: '"One job" is hard to measure. A better question is: **who asks for changes?** If accounting, design and the database team all send wishes for the same class, they will break each other\'s work.',
    simulator: {
      before: {
        rows: [[{ id: 'Invoice', fields: ['lines'], methods: ['total()', 'toPdf()', 'save()', 'sendByMail()'], note: 'Accounting, design, database and marketing all want changes in this one class.' }]],
        relations: [],
      },
      after: {
        rows: [
          [{ id: 'InvoiceService', methods: ['finish(invoice)'], note: 'Only puts the steps in order: save, make the PDF, send.' }],
          [
            { id: 'InvoicePdf', methods: ['render(invoice)'], note: 'Changes when the design changes.' },
            { id: 'Invoice', fields: ['lines'], methods: ['total()'], note: 'Changes when the accounting rules change.' },
            { id: 'InvoiceStore', methods: ['save(invoice)'], note: 'Changes when the database changes.' },
            { id: 'InvoiceMail', methods: ['send(invoice)'], note: 'Changes when the e-mail text changes.' },
          ],
        ],
        relations: [
          { from: 'InvoiceService', to: 'InvoicePdf', kind: 'has' }, { from: 'InvoiceService', to: 'Invoice', kind: 'uses' },
          { from: 'InvoiceService', to: 'InvoiceStore', kind: 'has' }, { from: 'InvoiceService', to: 'InvoiceMail', kind: 'has' },
        ],
      },
      changes: [
        {
          wish: 'Design: new logo on the PDF',
          before: { edit: ['Invoice'], says: 'The file with the tax calculation is open on your screen. Test everything again: total, saving, e-mail.' },
          after: { edit: ['InvoicePdf'], says: 'Test one thing: the PDF.' },
          lesson: 'One file in both cases. The difference is what you can break by accident.',
        },
        {
          wish: 'Accounting: a new tax rate',
          before: { edit: ['Invoice'], says: 'You can only test it with a PDF library and a database on your computer.' },
          after: { edit: ['Invoice'], says: 'A test of two lines: create an invoice, compare the total.' },
          lesson: 'A class that only calculates is the easiest thing in the world to test.',
        },
        {
          wish: 'Two people work at the same time: logo and e-mail text',
          before: { edit: ['Invoice'], says: 'Both change the same file. Merge conflict.' },
          after: { edit: ['InvoicePdf', 'InvoiceMail'], says: 'Two files, two people, no conflict.' },
          lesson: 'More files were changed here, and it is still better. Do not count files only; look at who gets in whose way.',
        },
      ],
    },
    pairs: [
      {
        title: 'The function that does everything', where: 'Backend',
        story: 'A route handler checks the input, talks to the database, calculates and sends an e-mail.',
        bad: { title: 'Four jobs in one place', marks: [2, 3, 5, 6, 8, 9], code: `app.post('/orders', async (req, res) => {
  if (!req.body.sku || req.body.quantity < 1)      // check the input
    return res.status(400).send('bad input');

  const price = await db.query('SELECT …');        // database
  const total = price * req.body.quantity * 1.21;  // calculation

  await db.query('INSERT INTO orders …');          // database again
  await mailer.send(req.user.email, 'Thank you');  // e-mail
  res.json({ total });
});` },
        good: { title: 'The route only translates', marks: [2, 3], code: `app.post('/orders', async (req, res) => {
  const input = OrderInput.parse(req.body);   // knows the input rules
  const order = await orders.place(input);    // knows the process
  res.json(order);
});

class OrderService {
  constructor(private store: OrderStore, private mail: OrderMail) {}

  async place(input: OrderInput) {
    const order = new Order(input);           // knows the calculation
    await this.store.save(order);
    await this.mail.thankYou(order);
    return order;
  }
}` },
        lesson: 'Now `place()` can also be used by an import job or a test. Before, it was locked inside an HTTP route.',
      },
      {
        title: 'The component that fetches, calculates and draws', where: 'Frontend (Angular)',
        story: 'The component grows with every wish, and nobody can test the calculation without a browser.',
        bad: { title: 'cart.component.ts', marks: [8, 9, 10, 14], code: `export class CartComponent {
  items: Item[] = [];
  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.http.get<Item[]>('/api/cart').subscribe(items => {
      this.items = items;
      let sum = 0;
      for (const i of items) sum += i.price * i.count;
      if (sum > 100) sum *= 0.9;                 // discount
      this.total = sum;
    });
  }
  format(n: number) { return n.toFixed(2) + ' €'; }
  total = 0;
}` },
        good: { title: 'Each part has one job', marks: [1, 5, 9], code: `export function cartTotal(items: Item[]) {        // rule
  const sum = items.reduce((s, i) => s + i.price * i.count, 0);
  return sum > 100 ? sum * 0.9 : sum;
}
export class CartApi {                            // server
  constructor(private http: HttpClient) {}
  load() { return this.http.get<Item[]>('/api/cart'); }
}
export class CartComponent {                      // screen
  items$ = this.api.load();
  total$ = this.items$.pipe(map(cartTotal));
  constructor(private api: CartApi) {}
}
// {{ total$ | async | currency:'EUR' }}          // format = a pipe` },
        lesson: 'The discount rule is now one small function. Test it in one line, without a browser.',
      },
    ],
    here: {
      file: 'inventory-hub/src/stock/allocation-planner.ts',
      code: ` * Decides which storages fill an order: the order's own region first (shorter
 * delivery), then the lowest pick priority. It only calculates and never
 * touches a database, which makes it easy to understand and to test.
 */
@Injectable()
export class AllocationPlanner {
  plan(needs: Need[], items: InventoryItem[], storages: Map<string, Storage>, regionId: string): Pick[] {`,
      text: 'In Inventory Hub, **deciding** where to take stock (`AllocationPlanner`) and **taking** it (`StockKeeper`) are two classes. The rule can be changed without touching a single database lock.',
    },
    signs: ['You need the word "and" to describe the class.', 'The imports mix worlds: database, e-mail and PDF in one file.', 'A small change breaks a test that has nothing to do with it.', 'The name is `…Manager`, `…Helper` or `Utils`.'],
    tooMuch: 'A class for every method. If you must open eight files to understand one order, you cut too much. Things that always change **together** belong together.',
    interview: { q: 'How do you decide if a class does too much?', a: '"I ask who would want to change it. If two different groups of people, for example accounting and design, would both open this file, I split it along that line. If it is always the same reason, I leave it together, even if the class has 200 lines."' },
  },

  // ── O ─────────────────────────────────────────────────────
  {
    id: 'O', letter: 'O', name: 'Open / Closed',
    plain: 'Add new code instead of changing old code.',
    official: 'Software should be open for extension, but closed for modification.',
    picture: 'A power socket. You buy a new lamp and plug it in. Nobody opens the wall.',
    why: 'Old code is tested and works. Every time you open it, you can break it. So find the thing that **keeps coming in new versions** and make a socket for it: an interface.',
    simulator: {
      before: {
        rows: [[{ id: 'Checkout', methods: ['pay(type, cents)'], note: 'Inside: `if (type === "card") … else if (type === "paypal") …`' }]],
        relations: [],
      },
      after: {
        rows: [
          [{ id: 'Checkout', methods: ['pay(method, cents)'], note: 'Calls `method.pay(cents)`. Does not know which one it is.' }],
          [{ id: 'PaymentMethod', kind: 'interface', methods: ['pay(cents)'], note: 'The socket.' }],
          [{ id: 'Card', methods: ['pay(cents)'] }, { id: 'PayPal', methods: ['pay(cents)'] }],
        ],
        relations: [
          { from: 'Checkout', to: 'PaymentMethod', kind: 'uses' },
          { from: 'Card', to: 'PaymentMethod', kind: 'implements' }, { from: 'PayPal', to: 'PaymentMethod', kind: 'implements' },
        ],
      },
      changes: [
        {
          wish: 'Add payment by bank transfer',
          before: { edit: ['Checkout'], says: 'One more `else if`, right next to the working card payment. Test all payments again.' },
          after: { edit: [], add: [{ row: 2, box: { id: 'BankTransfer', methods: ['pay(cents)'] }, relations: [{ from: 'BankTransfer', to: 'PaymentMethod', kind: 'implements' }] }], says: 'One new file. Card and PayPal cannot break, because nobody touched them.' },
          lesson: 'This is the change the socket was built for.',
        },
        {
          wish: 'Every payment needs a refund',
          before: { edit: ['Checkout'], says: 'One file, one new method with the same `if` chain.' },
          after: { edit: ['PaymentMethod', 'Card', 'PayPal'], says: 'The promise grows, so everybody who made the promise must change.' },
          lesson: 'Here the simple version wins! Nothing is open in **every** direction. You choose: new **kinds** are easy, or new **abilities** are easy.',
        },
        {
          wish: 'Write a log line for every payment',
          before: { edit: ['Checkout'], says: 'One line.' },
          after: { edit: ['Checkout'], says: 'One line too.' },
          lesson: 'Open/Closed does not mean "never edit a file". If the rule of the class itself changes, edit the class.',
        },
      ],
    },
    pairs: [
      {
        title: 'Shipping cost', where: 'Backend',
        story: 'Every new country adds a branch, and the function is already 80 lines long.',
        bad: { title: 'Grows with every country', marks: [2, 3, 4, 5], code: `function shipping(country: string, kg: number): number {
  if (country === 'NL') return 500;
  if (country === 'DE') return 700 + kg * 50;
  if (country === 'UK') return 1500 + kg * 90 + customs(kg);
  // next month: FR, ES, PL …
  throw new Error('unknown country');
}` },
        good: { title: 'A table of rules', marks: [4, 5, 6, 10, 11], code: `type ShippingRule = (kg: number) => number;

const RULES: Record<string, ShippingRule> = {
  NL: () => 500,
  DE: kg => 700 + kg * 50,
  UK: kg => 1500 + kg * 90 + customs(kg),
};

function shipping(country: string, kg: number): number {
  const rule = RULES[country];
  if (!rule) throw new Error('We do not ship to ' + country);
  return rule(kg);
}` },
        lesson: 'You do not always need classes. A table of functions is a socket too, and it is shorter.',
      },
      {
        title: 'Checking a form', where: 'Frontend (Angular)',
        story: 'Angular forms are built this way: you plug in validators, the form itself never changes.',
        bad: { title: 'One function knows all rules', marks: [3, 4, 5, 6], code: `function check(field: string, value: string): string | null {
  switch (field) {
    case 'email':    return value.includes('@') ? null : 'No @';
    case 'password': return value.length > 7 ? null : 'Too short';
    case 'age':      return +value > 17 ? null : 'Too young';
    // each new form adds cases here
    default: return null;
  }
}` },
        good: { title: 'Each rule is a small part', marks: [2, 3, 8], code: `// A rule is a function. Add as many as you like.
const minAge = (years: number): ValidatorFn => control =>
  +control.value >= years ? null : { minAge: years };

// The form combines them. FormControl never changes.
form = this.fb.group({
  email: ['', [Validators.required, Validators.email]],
  age:   ['', [Validators.required, minAge(18)]],
});` },
        lesson: 'You use Open/Closed every day: validators, pipes, interceptors, Express middleware. All of them are sockets.',
      },
    ],
    here: {
      file: 'inventory-hub/src/common/admin.guard.ts',
      code: `export class AdminGuard implements CanActivate {
  canActivate(): boolean {

export class NoImportRunningGuard implements CanActivate {
  constructor(private readonly databases: DatabaseService) {}

export const AdminOnly = () => applyDecorators(UseGuards(AdminGuard));
/** Put this on every controller method that changes inventory data. */
export const ChangesData = () => applyDecorators(UseGuards(AdminGuard, NoImportRunningGuard));`,
      text: 'When the rule "no changes while sample data is loading" came, it became a **second guard**. `AdminGuard` and about 20 controller methods stayed as they were; only the list in the last line grew.',
    },
    signs: ['The same `switch` on the same type in several files.', 'Every new customer, country or payment needs an edit in an old file.', 'You are afraid to open a file.'],
    tooMuch: 'An interface for something that exists only once. Wait for the **second** version: then you know where the socket must be. (This is YAGNI.)',
    interview: { q: 'Does Open/Closed mean you never change existing code?', a: '"No. Fixing a bug or changing a rule means editing. It means that a change I can foresee, like a new payment method, should be possible by adding a class. And I only prepare for changes that already happened once."' },
  },

  // ── L ─────────────────────────────────────────────────────
  {
    id: 'L', letter: 'L', name: 'Liskov Substitution',
    plain: 'A child must keep every promise of its parent.',
    official: 'If S is a subtype of T, objects of type T may be replaced with objects of type S without breaking the program. (Barbara Liskov, 1987)',
    picture: 'You order a taxi. Whichever car comes, it must bring you there. If one driver says "I do not drive on Mondays", it was not a taxi, no matter what is written on the door.',
    why: 'Code that uses the parent trusts its promises. A child that throws an error, returns something else or does nothing breaks code that was written long **before** the child existed.',
    simulator: {
      before: {
        rows: [
          [{ id: 'MonthlyFee', methods: ['collect(accounts)'], note: 'Calls `withdraw()` on every account once a month.' }, { id: 'CashMachine', methods: ['pay(account)'] }],
          [{ id: 'Account', kind: 'abstract', methods: ['deposit(cents)', 'withdraw(cents)'], note: 'Promise: every account can pay out money.' }],
          [{ id: 'Savings' }, { id: 'Youth' }],
        ],
        relations: [
          { from: 'MonthlyFee', to: 'Account', kind: 'uses' }, { from: 'CashMachine', to: 'Account', kind: 'uses' },
          { from: 'Savings', to: 'Account', kind: 'extends' }, { from: 'Youth', to: 'Account', kind: 'extends' },
        ],
      },
      after: {
        rows: [
          [{ id: 'MonthlyFee', methods: ['collect(accounts)'], note: 'Asks for `PaysOut` accounts. Others do not even fit in here.' }, { id: 'CashMachine', methods: ['pay(account)'] }],
          [{ id: 'PaysOut', kind: 'interface', methods: ['withdraw(cents)'], note: 'A promise that only some accounts make.' }, { id: 'Account', kind: 'abstract', methods: ['deposit(cents)'], note: 'Only what is true for every account.' }],
          [{ id: 'Savings' }, { id: 'Youth' }],
        ],
        relations: [
          { from: 'MonthlyFee', to: 'PaysOut', kind: 'uses' }, { from: 'CashMachine', to: 'PaysOut', kind: 'uses' },
          { from: 'Savings', to: 'PaysOut', kind: 'implements' }, { from: 'Youth', to: 'PaysOut', kind: 'implements' },
          { from: 'Savings', to: 'Account', kind: 'extends' }, { from: 'Youth', to: 'Account', kind: 'extends' },
        ],
      },
      changes: [
        {
          wish: 'New: a fixed account, locked for five years',
          before: { edit: ['MonthlyFee', 'CashMachine'], add: [{ row: 2, box: { id: 'Fixed', methods: ['withdraw() throws!'] }, relations: [{ from: 'Fixed', to: 'Account', kind: 'extends' }] }], says: '`withdraw()` throws an error. The monthly job stops in the middle of the night. Then everybody gets an `if (account instanceof Fixed)`.' },
          after: { edit: [], add: [{ row: 2, box: { id: 'Fixed' }, relations: [{ from: 'Fixed', to: 'Account', kind: 'extends' }] }], says: 'It is an `Account`, but it does not promise `PaysOut`. Giving it to the cash machine is an error while typing, not at night.' },
          lesson: 'The mistake was not in `Fixed`. It was the promise of the parent: "every account pays out" was never true.',
        },
        {
          wish: 'New: a student account, works like the others',
          before: { edit: [], add: [{ row: 2, box: { id: 'Student' }, relations: [{ from: 'Student', to: 'Account', kind: 'extends' }] }], says: 'No problem. It keeps the promise.' },
          after: { edit: [], add: [{ row: 2, box: { id: 'Student' }, relations: [{ from: 'Student', to: 'Account', kind: 'extends' }, { from: 'Student', to: 'PaysOut', kind: 'implements' }] }], says: 'No problem either.' },
          lesson: 'As long as all children behave the same, you do not notice the bad promise. It waits for the first exception.',
        },
      ],
    },
    pairs: [
      {
        title: 'The cache that sometimes lies', where: 'Backend',
        story: 'Both classes have the same methods, so TypeScript is happy. But they do not keep the same promise.',
        bad: { title: 'Same method, other meaning', marks: [2, 9, 10], code: `interface UserStore {
  /** Returns null when there is no such user. */
  find(id: string): Promise<User | null>;
}

class ApiUserStore implements UserStore {
  async find(id: string) {
    const res = await fetch('/users/' + id);
    if (res.status === 404) throw new Error('404');   // promised: null
    return res.json();                                // for a 500 too!
  }
}` },
        good: { title: 'The same promise, kept', marks: [4, 5], code: `class ApiUserStore implements UserStore {
  async find(id: string): Promise<User | null> {
    const res = await fetch('/users/' + id);
    if (res.status === 404) return null;              // as promised
    if (!res.ok) throw new Error('User service is down');
    return res.json();
  }
}

// One set of tests for ALL stores keeps them honest:
for (const store of [new MemoryUserStore(), new ApiUserStore()]) {
  test('unknown user is null', async () => {
    expect(await store.find('nobody')).toBeNull();
  });
}` },
        lesson: 'TypeScript compares **names and types**, not **behaviour**. The rest of the promise belongs in a comment and in a shared test.',
      },
      {
        title: 'Square and rectangle', where: 'Classic interview question',
        story: 'In mathematics, a square is a rectangle. In code, it is not, as soon as the sides can be changed.',
        bad: { title: 'Sounds right, is wrong', marks: [7, 8, 13], code: `class Rectangle {
  constructor(protected w: number, protected h: number) {}
  setWidth(w: number) { this.w = w; }
  area() { return this.w * this.h; }
}
class Square extends Rectangle {
  // keep it square: change both sides
  setWidth(w: number) { this.w = w; this.h = w; }
}

function makeWider(r: Rectangle) {
  r.setWidth(10);
  return r.area();     // a 5 × 5 square: expected 50, got 100
}` },
        good: { title: 'Share only what is really the same', marks: [1, 4, 8], code: `interface Shape { area(): number }

class Rectangle implements Shape {
  constructor(readonly w: number, readonly h: number) {}
  withWidth(w: number) { return new Rectangle(w, this.h); }
  area() { return this.w * this.h; }
}
class Square implements Shape {
  constructor(readonly side: number) {}
  area() { return this.side * this.side; }
}` },
        lesson: '"Is a" in daily language is not enough. Ask: **does it behave the same for everybody who uses the parent?**',
      },
    ],
    here: {
      file: 'dataflow-hub/src/lib/errors.ts',
      code: `export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

export class ConflictError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 409, 'CONFLICT', details);
    this.name = 'ConflictError';
  }
}`,
      text: 'In DataFlow Hub all errors extend `AppError`. One handler turns any of them into an answer, by reading `statusCode` and `code`. No child is special, so the handler needs no `if` for a new one.',
    },
    signs: ['A child method that throws "not supported" or is empty.', '`instanceof` checks in the code that uses the parent.', 'A comment like "do not call this for …".'],
    tooMuch: 'Deep family trees to keep everything "clean". Most of the time, small interfaces and "has" instead of "is" are simpler than finding the perfect parent.',
    interview: { q: 'Give an example of a Liskov violation.', a: '"A read-only file that extends File and throws in `write()`. Code that worked with every File crashes with this one. I would fix the promise: `Readable` for all, `Writable` only for those that can do it."' },
  },

  // ── I ─────────────────────────────────────────────────────
  {
    id: 'I', letter: 'I', name: 'Interface Segregation',
    plain: 'Ask only for what you need.',
    official: 'No client should be forced to depend on methods it does not use.',
    picture: 'You only want the light on, but the remote control has 60 buttons. A simple switch at the door would do.',
    why: 'A big interface connects people who have nothing to do with each other: a change for one of them disturbs all. Small interfaces also make tests easy, because a fake needs only one method.',
    simulator: {
      before: {
        rows: [
          [{ id: 'PrintButton', note: 'Needs only `print()`, but knows about scan and fax.' }, { id: 'ScanPage' }],
          [{ id: 'Machine', kind: 'interface', methods: ['print(doc)', 'scan(): doc', 'fax(doc, number)'], note: 'Everything that any machine could ever do.' }],
          [{ id: 'OfficeMachine' }, { id: 'HomePrinter', methods: ['scan() throws', 'fax() throws'], note: 'Can only print, but must have all three methods.' }],
        ],
        relations: [
          { from: 'PrintButton', to: 'Machine', kind: 'uses' }, { from: 'ScanPage', to: 'Machine', kind: 'uses' },
          { from: 'OfficeMachine', to: 'Machine', kind: 'implements' }, { from: 'HomePrinter', to: 'Machine', kind: 'implements' },
        ],
      },
      after: {
        rows: [
          [{ id: 'PrintButton', note: 'Works with everything that can print.' }, { id: 'ScanPage' }],
          [{ id: 'Printer', kind: 'interface', methods: ['print(doc)'] }, { id: 'Scanner', kind: 'interface', methods: ['scan(): doc'] }],
          [{ id: 'HomePrinter', note: 'One promise, one method.' }, { id: 'OfficeMachine', note: 'A class can make several promises.' }],
        ],
        relations: [
          { from: 'PrintButton', to: 'Printer', kind: 'uses' }, { from: 'ScanPage', to: 'Scanner', kind: 'uses' },
          { from: 'HomePrinter', to: 'Printer', kind: 'implements' }, { from: 'OfficeMachine', to: 'Printer', kind: 'implements' }, { from: 'OfficeMachine', to: 'Scanner', kind: 'implements' },
        ],
      },
      changes: [
        {
          wish: 'Scanning needs a quality setting',
          before: { edit: ['Machine', 'OfficeMachine', 'HomePrinter', 'ScanPage'], says: 'Even the home printer must be edited, and it cannot scan at all.' },
          after: { edit: ['Scanner', 'OfficeMachine', 'ScanPage'], says: 'Only those who scan.' },
          lesson: 'The home printer does not care about scanning any more.',
        },
        {
          wish: 'The office machine can staple now',
          before: { edit: ['Machine', 'OfficeMachine', 'HomePrinter'], says: 'One more method that throws in `HomePrinter`.' },
          after: { edit: ['OfficeMachine'], add: [{ row: 1, box: { id: 'Stapler', kind: 'interface', methods: ['staple(doc)'] }, relations: [{ from: 'OfficeMachine', to: 'Stapler', kind: 'implements' }] }], says: 'A new small promise. Nobody else notices.' },
          lesson: 'Adding a method to a big interface is an edit for everybody.',
        },
        {
          wish: 'Write a test for PrintButton',
          before: { edit: [], add: [{ row: 2, box: { id: 'FakeMachine', methods: ['print(doc)', 'scan() …', 'fax() …'] }, relations: [{ from: 'FakeMachine', to: 'Machine', kind: 'implements' }] }], says: 'The fake must have all methods.' },
          after: { edit: [], add: [{ row: 2, box: { id: 'FakePrinter', methods: ['print(doc)'] }, relations: [{ from: 'FakePrinter', to: 'Printer', kind: 'implements' }] }], says: 'One line: `{ print: doc => printed.push(doc) }`' },
          lesson: 'If a fake is hard to write, the interface is too big.',
        },
      ],
    },
    pairs: [
      {
        title: 'Passing the whole user', where: 'Backend',
        story: 'You do not need the word `interface` to break this rule. A parameter that is too big does it too.',
        bad: { title: 'Asks for much more than it needs', marks: [1, 8], code: `function greeting(user: User): string {
  return 'Hello ' + user.firstName;
}

// The test must invent a complete user:
greeting({
  id: '1', firstName: 'Ana', lastName: 'X', email: 'a@b.c',
  passwordHash: '…', roles: [], createdAt: new Date(),
});` },
        good: { title: 'Asks for one field', marks: [1], code: `function greeting(person: { firstName: string }): string {
  return 'Hello ' + person.firstName;
}

greeting({ firstName: 'Ana' });   // test
greeting(user);                   // a full user still fits
greeting(employee);               // and now others fit too` },
        lesson: 'In TypeScript, a small type is enough. And the function can no longer leak the `passwordHash` by accident.',
      },
      {
        title: 'Read or write?', where: 'Backend',
        story: 'A report only reads. Why should it be able to delete?',
        bad: { title: 'One big repository', marks: [5, 6, 10], code: `interface OrderRepository {
  find(id: string): Promise<Order>;
  search(q: Query): Promise<Order[]>;

  save(order: Order): Promise<void>;
  delete(id: string): Promise<void>;
}

class SalesReport {
  constructor(private orders: OrderRepository) {}
}` },
        good: { title: 'Two roles', marks: [1, 5, 12], code: `interface OrderReader {
  find(id: string): Promise<Order>;
  search(q: Query): Promise<Order[]>;
}
interface OrderWriter {
  save(order: Order): Promise<void>;
  delete(id: string): Promise<void>;
}
class SqlOrders implements OrderReader, OrderWriter { /* … */ }

class SalesReport {
  constructor(private orders: OrderReader) {}   // cannot delete
}` },
        lesson: 'Later, `OrderReader` can point to a read-only copy of the database. The report will not notice.',
      },
    ],
    here: {
      file: 'inventory-hub/src/cache/redis.service.ts',
      code: `export class RedisService implements OnModuleDestroy {

  async onModuleDestroy(): Promise<void> { this.client?.disconnect(); }`,
      text: 'NestJS and Angular do not have one big "Lifecycle" interface. They have many with one method each: `OnModuleInit`, `OnModuleDestroy`, `OnInit`, `OnDestroy`. `RedisService` only wants to know when the program ends, so it promises exactly that.',
    },
    signs: ['Methods that throw "not supported" or stay empty.', 'A fake for a test that needs ten methods.', 'Names like `IUserService` with 25 methods.'],
    tooMuch: 'One interface per method, everywhere. Group methods that the **same caller** uses together, like `find` and `search`.',
    interview: { q: 'What is the difference between S and I?', a: '"S looks at the class from the inside: how many reasons does it have to change? I looks from the outside: how much does a caller have to know? A class can have one clear job and still offer an interface that is too big for most of its callers."' },
  },

  // ── D ─────────────────────────────────────────────────────
  {
    id: 'D', letter: 'D', name: 'Dependency Inversion',
    plain: 'Important code must not depend on tools.',
    official: 'High-level modules should not depend on low-level modules. Both should depend on abstractions.',
    picture: 'A lamp is not soldered to the power plant. Both agreed on a plug. You can change the lamp or the power company at any time.',
    why: 'Your business rules live for ten years; a mail provider or a database library may not. So the **rules say what they need** (an interface), and the tool adapts to it.',
    simulator: {
      before: {
        rows: [
          [{ id: 'OrderService', methods: ['place(order)'], note: 'Contains `new MySqlOrders()` and `new SmtpMail()`.' }],
          [{ id: 'MySqlOrders', methods: ['insert(order)'] }, { id: 'SmtpMail', methods: ['send(to, text)'] }],
        ],
        relations: [{ from: 'OrderService', to: 'MySqlOrders', kind: 'owns' }, { from: 'OrderService', to: 'SmtpMail', kind: 'owns' }],
      },
      after: {
        rows: [
          [{ id: 'main', name: 'main.ts', methods: ['connects everything'], note: 'The only place that knows the real tools. In Angular and NestJS, the framework does this.' }, { id: 'OrderService', methods: ['place(order)'], note: 'Knows only what it needs: somebody who saves and somebody who tells the customer.' }],
          [{ id: 'OrderStore', kind: 'interface', methods: ['save(order)'], note: 'Belongs to the order code, not to the database code.' }, { id: 'Notifier', kind: 'interface', methods: ['orderPlaced(order)'] }],
          [{ id: 'MySqlOrders' }, { id: 'SmtpMail' }],
        ],
        relations: [
          { from: 'main', to: 'OrderService', kind: 'uses' },
          { from: 'OrderService', to: 'OrderStore', kind: 'has' }, { from: 'OrderService', to: 'Notifier', kind: 'has' },
          { from: 'MySqlOrders', to: 'OrderStore', kind: 'implements' }, { from: 'SmtpMail', to: 'Notifier', kind: 'implements' },
        ],
      },
      changes: [
        {
          wish: 'Move to PostgreSQL',
          before: { edit: ['OrderService'], add: [{ row: 1, box: { id: 'PostgresOrders', methods: ['insert(order)'] }, relations: [{ from: 'OrderService', to: 'PostgresOrders', kind: 'owns' }] }], says: 'The file with the order rules must be changed, although no rule changed.' },
          after: { edit: ['main'], add: [{ row: 2, box: { id: 'PostgresOrders' }, relations: [{ from: 'PostgresOrders', to: 'OrderStore', kind: 'implements' }] }], says: 'One new class and one line in `main.ts`.' },
          lesson: 'Somebody always has to know the real tool. The trick is that it is **only one place**, and not the important one.',
        },
        {
          wish: 'Write a quick test for the order rules',
          before: { edit: ['OrderService'], says: 'Not possible without MySQL and a mail server. First you must rebuild the class.' },
          after: { edit: [], add: [{ row: 2, box: { id: 'FakeOrders' }, relations: [{ from: 'FakeOrders', to: 'OrderStore', kind: 'implements' }] }], says: 'A fake with a simple list. The test takes milliseconds.' },
          lesson: 'For most teams this is the main profit. Databases rarely change, but tests run every day.',
        },
        {
          wish: 'Orders get a new field "note"',
          before: { edit: ['MySqlOrders'], says: 'One edit in the SQL.' },
          after: { edit: ['MySqlOrders'], says: 'Also one edit in the SQL.' },
          lesson: 'No difference. The principle helps when you swap or fake a tool, not for every change.',
        },
      ],
    },
    pairs: [
      {
        title: 'Time is a dependency too', where: 'Backend',
        story: 'The test passes in the morning and fails in the evening. Or: you must wait 15 minutes to see the result.',
        bad: { title: 'Takes the time by itself', marks: [5, 9], code: `class LoginCode {
  private createdAt = new Date();

  isValid() {
    return Date.now() - this.createdAt.getTime() < 15 * 60_000;
  }
}

await sleep(15 * 60_000);          // really?
expect(code.isValid()).toBe(false);` },
        good: { title: 'Somebody tells it the time', marks: [3, 10], code: `class LoginCode {
  private createdAt: number;
  constructor(private now: () => number = Date.now) { this.createdAt = now(); }

  isValid() { return this.now() - this.createdAt < 15 * 60_000; }
}

let time = 0;
const code = new LoginCode(() => time);
time = 15 * 60_000;                // jump forward
expect(code.isValid()).toBe(false);` },
        lesson: 'Time, random numbers, files, network: everything you cannot control in a test should come from outside.',
      },
      {
        title: 'The browser storage', where: 'Frontend (Angular)',
        story: 'Ten components call `localStorage` directly. Now the data must move to the server.',
        bad: { title: 'Tied to one tool', marks: [5], code: `@Component({ /* … */ })
export class SettingsComponent {
  save(settings: Settings) {
    // also in nine other components
    localStorage.setItem('settings', JSON.stringify(settings));
  }
}` },
        good: { title: 'Asks for a promise', marks: [1, 7, 13], code: `export abstract class SettingsStore {
  abstract save(settings: Settings): void;
}

@Component({ /* … */ })
export class SettingsComponent {
  constructor(private store: SettingsStore) {}
  save(settings: Settings) { this.store.save(settings); }
}

// app.config.ts: the one place that knows the tool
providers: [
  { provide: SettingsStore, useClass: BrowserSettings },
]` },
        lesson: 'An abstract class is used here, because TypeScript interfaces disappear when the program runs, and Angular needs something to hold on to.',
      },
    ],
    here: {
      file: 'scale-hub/src/platform/psp-guard.ts',
      code: `export interface PspGuardOptions {
  maxInflight: number;
  failureThreshold: number;
  cooldownMs: number;
  now?: () => number;
}

  constructor(private readonly opts: PspGuardOptions) {
    this.now = opts.now ?? Date.now;
  }`,
      text: 'The circuit breaker in Scale Hub waits some seconds before it tries again. Its `now` comes from outside, so the tests jump through "open → half open → closed" without waiting. No interface, no framework: one optional function.',
    },
    signs: ['`new SomeTool()` in the middle of a business class.', 'A test that needs a real database, the internet, or `sleep()`.', 'The name of a company (`Stripe`, `Mailgun`) all over the code.'],
    tooMuch: 'An interface for every class "because of DI". Helpers without surprises, such as a calculation, can be used directly. Passing something in from outside does not need an interface either.',
    interview: { q: 'Dependency Inversion, Dependency Injection, IoC: what is what?', a: '"**Inversion** is the principle: my rules define the interface, the tool adapts. **Injection** is a technique: the object gets its helpers through the constructor. An **IoC container**, like in Angular or NestJS, is a tool that does the injection for me. I can use the principle without any container."' },
  },
];
