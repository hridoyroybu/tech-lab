import type { Principle } from './types';

export const SIMPLE: Principle[] = [
  // ── KISS ──────────────────────────────────────────────────
  {
    id: 'KISS', letter: 'K', name: 'KISS: Keep It Simple',
    plain: 'Of two ways that work, take the one that is easier to read.',
    official: 'Keep It Simple, Stupid. (US Navy, 1960: a plane must be repairable by a normal mechanic with simple tools.)',
    picture: 'Directions: "second street left, then you see it" beats a perfect map with 40 symbols.',
    why: 'Code is written once and read a hundred times, often by somebody tired who is looking for a bug. **Simple does not mean short, and not primitive.** It means: few things to keep in your head at the same time.',
    simulator: {
      before: {
        rows: [
          [{ id: 'DiscountEngine', methods: ['run(customer)'] }, { id: 'RuleFactory', methods: ['create(type)'] }],
          [{ id: 'RuleRegistry', fields: ['rules'] }, { id: 'DiscountRule', kind: 'abstract', methods: ['matches(c)', 'percent()'] }],
          [{ id: 'VipRule' }, { id: 'StaffRule' }],
        ],
        relations: [
          { from: 'DiscountEngine', to: 'RuleFactory', kind: 'has' }, { from: 'DiscountEngine', to: 'RuleRegistry', kind: 'has' },
          { from: 'RuleFactory', to: 'DiscountRule', kind: 'uses' }, { from: 'RuleRegistry', to: 'DiscountRule', kind: 'has' },
          { from: 'VipRule', to: 'DiscountRule', kind: 'extends' }, { from: 'StaffRule', to: 'DiscountRule', kind: 'extends' },
        ],
      },
      after: { rows: [[{ id: 'prices', name: 'prices.ts', methods: ['discount(customer)'], note: 'Three lines: `if (c.isStaff) return 30; if (c.isVip) return 10; return 0;`' }]], relations: [] },
      changes: [
        {
          wish: 'VIPs get 15% instead of 10%',
          before: { edit: ['VipRule'], says: 'One number. But first you open the engine, the factory and the registry to find out where it is.' },
          after: { edit: ['prices'], says: 'One number, and you see all discounts at once.' },
          lesson: 'The edit is the same. **Finding** it takes two minutes or two seconds.',
        },
        {
          wish: 'New: 5% for students',
          before: { edit: ['RuleFactory', 'RuleRegistry'], add: [{ row: 2, box: { id: 'StudentRule' }, relations: [{ from: 'StudentRule', to: 'DiscountRule', kind: 'extends' }] }], says: 'A new class, and it must be registered in two places. Forget one, and nothing happens, without any error.' },
          after: { edit: ['prices'], says: 'One more line.' },
          lesson: 'Open/Closed was used here for something that fits in three lines.',
        },
        {
          wish: 'The shop owner wants to create 200 rules in the admin page',
          before: { edit: ['RuleFactory', 'DiscountRule'], says: 'Still needs work: rules must come from the database.' },
          after: { edit: ['prices'], add: [{ row: 1, box: { id: 'RuleTable', name: 'rules (table)', kind: 'outside' }, relations: [{ from: 'prices', to: 'RuleTable', kind: 'uses' }] }], says: 'Now a bigger solution is right. And now you know what it must look like.' },
          lesson: 'KISS does not say "never". It says "when the problem is really that big".',
        },
      ],
    },
    pairs: [
      {
        title: 'Clever or clear', where: 'Everywhere',
        story: 'Both do the same. Which one do you want to see at 3 in the morning?',
        bad: { title: 'One line, five ideas', marks: [2, 3], code: `const best = (o: Order[]) =>
  Object.entries(o.reduce((a, { customer: c, total: t }) =>
    ({ ...a, [c]: (a[c] ?? 0) + t }), {} as Record<string, number>))
    .sort(([, x], [, y]) => y - x)[0]?.[0];` },
        good: { title: 'Names instead of tricks', marks: [2, 7], code: `function bestCustomer(orders: Order[]): string | undefined {
  const totals = new Map<string, number>();
  for (const order of orders) {
    const before = totals.get(order.customer) ?? 0;
    totals.set(order.customer, before + order.total);
  }
  const [best] = [...totals].sort((a, b) => b[1] - a[1]);
  return best?.[0];
}` },
        lesson: 'More lines, less thinking. The clever version also copies the whole object for every order, so it gets slow with many customers.',
      },
      {
        title: 'Leave early', where: 'Everywhere',
        story: 'Every level of nesting is one more thing to remember.',
        bad: { title: 'Four levels deep', marks: [2, 3, 5, 6], code: `async function cancel(id: string, user: User) {
  if (user) {
    if (user.isAdmin) {
      const order = await orders.find(id);
      if (order) {
        if (order.status !== 'shipped') {
          await orders.cancel(order);
          return 'ok';
        } else { return 'already shipped'; }
      } else { return 'not found'; }
    } else { return 'not allowed'; }
  } else { return 'not logged in'; }
}` },
        good: { title: 'One check per line', marks: [2, 3, 6, 7], code: `async function cancel(id: string, user?: User) {
  if (!user) return 'not logged in';
  if (!user.isAdmin) return 'not allowed';

  const order = await orders.find(id);
  if (!order) return 'not found';
  if (order.status === 'shipped') return 'already shipped';

  await orders.cancel(order);
  return 'ok';
}` },
        lesson: 'First all reasons to stop, then the real work. The last lines are the normal case, without any nesting.',
      },
    ],
    here: {
      file: 'inventory-hub/src/cache/redis.service.ts',
      code: `  async attempt<T>(command: (redis: Redis) => Promise<T>): Promise<T | null> {
    if (!this.client) return null;
    try {
      return await command(this.client);
    } catch {
      return null;
    }
  }`,
      text: 'What happens when Redis is down? There could be a health checker, a fallback class and a switch between them. Instead there is one small method: if it does not work, the answer is `null`, and the caller asks the database. The whole rule fits on a postcard.',
    },
    signs: ['You need a drawing to explain a small feature.', 'You use words like "engine", "framework" or "generic" for one use case.', 'A new colleague asks "where does it actually happen?"'],
    tooMuch: 'Calling something "simple" to skip work. No checks and no error handling is not simple, it is unfinished. The simple solution still solves the **whole** problem.',
    interview: { q: 'How do you keep a solution simple?', a: '"I write the direct version first. Then I ask if somebody else can understand it without me. I add a pattern only when I can name the problem it solves today."' },
  },

  // ── YAGNI ─────────────────────────────────────────────────
  {
    id: 'YAGNI', letter: 'Y', name: 'YAGNI: You Aren\'t Gonna Need It',
    plain: 'Do not build for a future that may never come.',
    official: 'Always implement things when you actually need them, never when you just foresee that you need them. (Ron Jeffries, Extreme Programming)',
    picture: 'Buying a bus, because one day you might have ten children. Until then you pay for fuel, insurance and a big parking spot.',
    why: 'Code for later costs **four times**: you build it, you test it, everybody reads it, and most of the time the future looks different, so you have to rebuild it.',
    simulator: {
      before: {
        rows: [
          [{ id: 'ExportService' }, { id: 'ExporterFactory', methods: ['create(format)'] }],
          [{ id: 'PluginLoader', note: 'For formats that other companies will write. Nobody ever did.' }, { id: 'Exporter', kind: 'interface', methods: ['header(columns)', 'row(customer)'] }],
          [{ id: 'CsvExporter', note: 'The only one that exists.' }],
        ],
        relations: [
          { from: 'ExportService', to: 'ExporterFactory', kind: 'has' }, { from: 'ExporterFactory', to: 'PluginLoader', kind: 'has' },
          { from: 'ExporterFactory', to: 'Exporter', kind: 'uses' }, { from: 'CsvExporter', to: 'Exporter', kind: 'implements' },
        ],
      },
      after: { rows: [[{ id: 'ExportService' }], [{ id: 'CsvExport', methods: ['write(customers)'], note: 'Does what somebody asked for.' }]], relations: [{ from: 'ExportService', to: 'CsvExport', kind: 'has' }] },
      changes: [
        {
          wish: 'Add the column "phone" (really happened)',
          before: { edit: ['ExportService', 'CsvExporter'], says: 'And you check if the factory and the plugins still work.' },
          after: { edit: ['CsvExport'], says: 'One line.' },
          lesson: 'Normal, boring wishes are the most common ones. They get slower with every layer.',
        },
        {
          wish: 'One year later: Excel too (really happened)',
          before: { edit: ['Exporter', 'ExporterFactory', 'CsvExporter'], add: [{ row: 2, box: { id: 'ExcelExporter' }, relations: [{ from: 'ExcelExporter', to: 'Exporter', kind: 'implements' }] }], says: 'The prepared interface does not fit: Excel needs several sheets, not rows. It must be changed anyway.' },
          after: { edit: ['ExportService', 'CsvExport'], add: [{ row: 1, box: { id: 'ExcelExport', methods: ['write(customers)'] }, relations: [{ from: 'ExportService', to: 'ExcelExport', kind: 'has' }] }], says: 'One hour of work, with two real examples in front of you. Now an interface makes sense.' },
          lesson: 'A guess made one year early is usually wrong. With two real cases you do not have to guess.',
        },
        {
          wish: 'Other companies write plugins (never happened)',
          before: { edit: [], says: 'Prepared, tested, documented. And never used.' },
          after: { edit: [], says: 'Nothing lost.' },
          lesson: 'This is the normal end of "we will need it one day".',
        },
      ],
    },
    pairs: [
      {
        title: 'Options that nobody uses', where: 'Backend',
        story: 'Every option doubles the number of cases you should test.',
        bad: { title: 'Ready for everything', marks: [3, 4, 5, 6, 7], code: `interface MailOptions {
  to: string;
  retries?: number;          // always 3
  provider?: 'smtp' | 'ses'; // always 'smtp'
  template?: string;         // never used
  priority?: number;         // never used
  beforeSend?: () => void;   // "for plugins"
}
async function sendMail(options: MailOptions) { /* 120 lines */ }` },
        good: { title: 'Ready for today', marks: [1], code: `async function sendMail(to: string, subject: string, text: string) {
  await retry(3, () => smtp.send({ to, subject, text }));
}

// When somebody really needs a template:
// add it then. It takes ten minutes.` },
        lesson: 'Adding a parameter later is easy. Removing one that others may use is very hard.',
      },
      {
        title: 'The interface with one class', where: 'Backend',
        story: 'Every class gets an interface with the letter I, "in case we swap it".',
        bad: { title: 'Two files for one thing', marks: [1, 6, 10], code: `interface ITaxCalculator {
  tax(cents: number): number;
}

@Injectable()
class TaxCalculatorImpl implements ITaxCalculator {
  tax(cents: number) { return Math.round(cents * 0.21); }
}

constructor(@Inject('ITaxCalculator') private tax: ITaxCalculator) {}` },
        good: { title: 'One thing', marks: [2, 6], code: `@Injectable()
class TaxCalculator {
  tax(cents: number) { return Math.round(cents * 0.21); }
}

constructor(private tax: TaxCalculator) {}

// A second country? Rename this class to DutchTax and
// extract the interface now. The editor does it in seconds.` },
        lesson: 'A calculation has no surprises: no network, no time. It needs no fake, so it needs no interface.',
      },
    ],
    here: {
      file: 'inventory-hub/src/stock/stock-keeper.ts',
      code: `export class StockKeeper {
  constructor(private readonly planner: AllocationPlanner) {}`,
      text: '`StockKeeper` asks for the real class `AllocationPlanner`, not for an `IPlanner`. There is one way to plan. If a second one comes ("oldest stock first"), the interface will be extracted on that day.',
    },
    signs: ['"We might need it later" is the only reason.', 'An interface with exactly one class, and no fake for tests.', 'Settings that have had the same value since the first day.'],
    tooMuch: 'Using YAGNI against things that are **expensive to change later**: how data is stored, public addresses (URLs), security, saving money as cents. Think about these early.',
    interview: { q: 'Does YAGNI contradict Open/Closed?', a: '"They work one after the other. YAGNI says: write the direct version first. When the second case really comes, Open/Closed tells me how to cut it. So I open the door when somebody knocks, not before."' },
  },

  // ── DRY ───────────────────────────────────────────────────
  {
    id: 'DRY', letter: 'D', name: 'DRY: Don\'t Repeat Yourself',
    plain: 'Every rule has exactly one home.',
    official: 'Every piece of knowledge must have a single, unambiguous, authoritative representation within a system. (The Pragmatic Programmer)',
    picture: 'Your new phone number is on the website, on the door and on 500 flyers. When it changes, one of them will stay wrong.',
    why: 'DRY is about **knowledge**, not about similar lines. Two functions that look the same today, but change for different reasons, are not a repetition. They only look alike.',
    simulator: {
      before: {
        rows: [[
          { id: 'SignupForm', methods: ['checkEmail()'] }, { id: 'ProfilePage', methods: ['checkEmail()'] }, { id: 'InviteJob', methods: ['checkEmail()'] },
        ]],
        relations: [],
      },
      after: {
        rows: [
          [{ id: 'SignupForm' }, { id: 'ProfilePage' }, { id: 'InviteJob' }],
          [{ id: 'EmailAddress', methods: ['parse(text)'], note: 'The only place that knows what a valid address is.' }],
        ],
        relations: [{ from: 'SignupForm', to: 'EmailAddress', kind: 'uses' }, { from: 'ProfilePage', to: 'EmailAddress', kind: 'uses' }, { from: 'InviteJob', to: 'EmailAddress', kind: 'uses' }],
      },
      changes: [
        {
          wish: 'Allow a plus sign: ana+shop@mail.com',
          before: { edit: ['SignupForm', 'ProfilePage', 'InviteJob'], says: 'Three edits. If you forget one, people can sign up, but cannot save their profile.' },
          after: { edit: ['EmailAddress'], says: 'One edit, correct everywhere.' },
          lesson: 'The dangerous part is not the extra work. It is the copy that you forget.',
        },
        {
          wish: 'Only for sign-up: no throw-away addresses',
          before: { edit: ['SignupForm'], says: 'One edit.' },
          after: { edit: ['SignupForm'], says: 'One edit, in `SignupForm`. **Not** in `EmailAddress`.' },
          lesson: 'A trap! A flag like `parse(text, { isSignup: true })` in the shared class is the beginning of a mess. This rule belongs to sign-up only.',
        },
      ],
    },
    pairs: [
      {
        title: 'The same rule in three places', where: 'Backend + frontend',
        story: '"An order above 100 € ships for free." The number is in the API, in the web page and in the e-mail.',
        bad: { title: 'Three copies of one decision', marks: [2, 5, 8], code: `// api/orders.ts
const shipping = total >= 10000 ? 0 : 495;

// web/cart.component.ts
freeShipping = this.total >= 10000;

// mail/confirmation.ts
if (order.total > 10000) text += 'Free shipping!';  // > or >= ?` },
        good: { title: 'One home, others ask', marks: [2, 3, 6], code: `// orders/shipping.ts
const FREE_FROM = 10000;
export const shippingCost = (total: number) => (total >= FREE_FROM ? 0 : 495);

// The API calculates it and sends the result:
{ "total": 12000, "shipping": 0 }

// The web page and the e-mail only show it:
if (order.shipping === 0) text += 'Free shipping!';` },
        lesson: 'The bug was already there: `>` in the e-mail and `>=` in the API. With copies, this is only a matter of time.',
      },
      {
        title: 'Too DRY', where: 'Everywhere',
        story: 'Two functions looked the same, so somebody made one. Then the wishes came.',
        bad: { title: 'One function, many switches', marks: [2, 3, 4], code: `function renderCard(item: Product | Customer, options: {
  isCustomer?: boolean;
  showPrice?: boolean;
  hideImage?: boolean;       // only for customers
  compact?: boolean;
}) {
  // 90 lines with if (options.isCustomer && !options.compact) …
}` },
        good: { title: 'Two simple functions', marks: [1, 5, 9], code: `function productCard(p: Product) {
  return card(image(p.photo), title(p.name), price(p.cents));
}

function customerCard(c: Customer) {
  return card(title(c.name), text(c.city));
}

// Share the small building blocks: card, title, price.
// Not the decision which of them to use.` },
        lesson: '**Rule of three:** write it once, copy it once, and only at the third time make it shared. Then you can see what is really the same.',
      },
    ],
    here: {
      file: 'inventory-hub/src/common/gateway-signature.ts',
      code: ` * KEEP IN SYNC with backend/src/lib/gateway-signature.ts, scale-hub and
 * dataflow-hub/src/lib/gateway-signature.ts — every side must
 * build the exact same canonical string.`,
      text: 'A copy **on purpose**. Four services sign requests with the same 50 lines. A shared package would mean that all four must be updated and released together, and that is worse than a copy. But it comes with a warning and with tests.',
    },
    signs: ['"Did you also change it in …?" in a code review.', 'The same number or text in several files.', 'A bug that was fixed comes back in another place.'],
    tooMuch: 'Making everything shared. A shared function connects all of its users. **A little copying is better than the wrong connection.**',
    interview: { q: 'When is duplicated code fine?', a: '"When the two places change for different reasons. I ask: if one of them changes, must the other one change too? If yes, it is one rule and needs one home. If no, it is a coincidence and I leave it."' },
  },
];
