import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

export type Category = 'Creational' | 'Structural' | 'Behavioral';

export interface PatternDef {
  id: string;
  name: string;
  category: Category;
  icon: string;
  intent: string;
  participants: string[];         // key participants / roles
  whenToUse: string[];
  realWorld: string[];
  codeKey: string;
  interactive?: boolean;
}

// ── Observer demo types ───────────────────────────────────────
interface ObsSubscriber { id: number; name: string; active: boolean; lastEvent: string; }

// ── Strategy demo types ───────────────────────────────────────
type SortStrategy = 'bubble' | 'insertion' | 'quick';

@Component({
  selector: 'app-design-patterns',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './design-patterns.component.html',
  styleUrl: './design-patterns.component.scss',
})
export class DesignPatternsComponent {

  activeCategory: Category = 'Creational';
  readonly categories: Category[] = ['Creational', 'Structural', 'Behavioral'];

  // ── Pattern definitions ────────────────────────────────────
  readonly patterns: PatternDef[] = [
    // ── Creational ───────────────────────────────────────────
    {
      id: 'singleton', name: 'Singleton', category: 'Creational', icon: '1️⃣',
      intent: 'Ensures a class has only one instance and provides a global access point to it.',
      participants: ['Singleton — holds a private static instance and exposes a static getInstance() method.'],
      whenToUse: [
        'One shared resource — database pool, logger, config, feature flags.',
        'Global state that must be consistent across the application.',
        'Expensive initialisation that should only happen once.',
      ],
      realWorld: ['Node.js module cache (require() returns the same export)', 'Database connection pool', 'Angular services provided at root (singleton by default)'],
      codeKey: 'singleton', interactive: true,
    },
    {
      id: 'factory', name: 'Factory Method', category: 'Creational', icon: '🏭',
      intent: 'Defines an interface for creating objects but lets subclasses decide which class to instantiate.',
      participants: ['Creator — declares the factory method.', 'ConcreteCreator — overrides the factory method.', 'Product — the interface of created objects.', 'ConcreteProduct — the actual object created.'],
      whenToUse: [
        'You don\'t know ahead of time what class to instantiate.',
        'You want subclasses to control what gets created.',
        'Creating objects that should be easily swapped via configuration.',
      ],
      realWorld: ['Notification factory: createNotifier("sms") returns an SmsNotifier, "email" an EmailNotifier', 'Angular useFactory providers (build a service based on config)', 'React.createElement() (a simple factory function)', 'Database driver chosen from the connection string (pg, mysql, sqlite)'],
      codeKey: 'factory',
    },
    {
      id: 'builder', name: 'Builder', category: 'Creational', icon: '🔨',
      intent: 'Separates the construction of a complex object from its representation, allowing the same construction process to create different representations.',
      participants: ['Director — orchestrates building steps.', 'Builder — interface declaring build steps.', 'ConcreteBuilder — implements build steps.', 'Product — the complex object being built.'],
      whenToUse: [
        'Constructing complex objects with many optional parameters.',
        'Avoiding "telescoping constructor" anti-pattern.',
        'Building the same object in different configurations.',
      ],
      realWorld: ['SQL query builders: knex / Kysely .select().where().orderBy()', 'Angular FormBuilder', 'URLSearchParams built one parameter at a time', 'Test data builders: aUser().withRole("admin").build()'],
      codeKey: 'builder',
    },
    {
      id: 'prototype', name: 'Prototype', category: 'Creational', icon: '🧬',
      intent: 'Creates new objects by copying (cloning) an existing object, avoiding the cost of creating from scratch.',
      participants: ['Prototype — interface declaring a clone() method.', 'ConcretePrototype — implements clone().', 'Client — calls clone() to create new objects.'],
      whenToUse: [
        'Object creation is expensive but copying is cheap.',
        'Classes to instantiate are specified at runtime.',
        'Avoiding a class hierarchy of factories.',
      ],
      realWorld: ['JavaScript itself: Object.create(proto) makes objects from a prototype', 'structuredClone() for deep copies', 'Cloning a pre-configured template (default form, game enemy) and tweaking it', 'Copying an existing document as the start of a new one'],
      codeKey: 'prototype',
    },
    // ── Structural ───────────────────────────────────────────
    {
      id: 'adapter', name: 'Adapter', category: 'Structural', icon: '🔌',
      intent: 'Converts an incompatible interface into one the client expects. Allows classes that couldn\'t work together to collaborate.',
      participants: ['Target — interface the client expects.', 'Adaptee — existing class with incompatible interface.', 'Adapter — wraps Adaptee, implements Target.', 'Client — uses Target interface.'],
      whenToUse: [
        'Integrating a third-party library with a different API.',
        'Migrating legacy code without changing its internals.',
        'Making multiple APIs conform to one interface.',
      ],
      realWorld: ['Payment gateway adapters (Stripe / PayPal behind one PaymentGateway interface)', 'Wrapping an old callback-style library so it returns Promises (util.promisify)', 'Converting an XML API response into the JSON shape your app expects', 'ORM database adapters (PostgreSQL / MySQL / SQLite behind one API)'],
      codeKey: 'adapter',
    },
    {
      id: 'decorator', name: 'Decorator', category: 'Structural', icon: '🎀',
      intent: 'Attaches additional responsibilities to an object dynamically. A flexible alternative to subclassing for extending functionality.',
      participants: ['Component — interface for objects that can be decorated.', 'ConcreteComponent — the object to be decorated.', 'Decorator — wraps a Component, adding behaviour.', 'ConcreteDecorator — adds specific behaviour.'],
      whenToUse: [
        'Adding behaviour to individual objects without affecting others.',
        'When subclassing would lead to an explosion of classes.',
        'Layering behaviours like logging, caching, auth.',
      ],
      realWorld: ['Wrapping a fetch function with retry, then logging, then caching: each wrapper has the same signature', 'Node streams: a file stream wrapped by gzip, then by encryption', 'React higher-order components: withAuth(Component)', 'Note: TypeScript @Component / @Injectable are a language feature that attaches metadata, not this pattern'],
      codeKey: 'decorator',
    },
    {
      id: 'facade', name: 'Facade', category: 'Structural', icon: '🏛️',
      intent: 'Provides a simplified interface to a complex subsystem, hiding its complexity from clients.',
      participants: ['Facade — simple interface the client calls.', 'Subsystem classes — complex components the facade coordinates.'],
      whenToUse: [
        'Simplifying a complex library or framework for common use cases.',
        'Layering a system so only the facade is exposed.',
        'Reducing tight coupling between clients and a subsystem.',
      ],
      realWorld: ['Angular HttpClient (facade over XMLHttpRequest/fetch + interceptors)', 'AWS SDK (facade over complex REST APIs)', 'OrderService coordinating Inventory + Payment + Email', 'jQuery $.ajax() (one call hiding XMLHttpRequest details)'],
      codeKey: 'facade',
    },
    {
      id: 'proxy', name: 'Proxy', category: 'Structural', icon: '🪞',
      intent: 'Provides a surrogate or placeholder for another object to control access, add lazy loading, caching, or logging.',
      participants: ['Subject — common interface for RealSubject and Proxy.', 'RealSubject — the real object doing the work.', 'Proxy — controls access to RealSubject.'],
      whenToUse: [
        'Lazy loading expensive objects (virtual proxy).',
        'Access control and authentication (protection proxy).',
        'Caching results of expensive operations (caching proxy).',
        'Logging, auditing, or monitoring (logging proxy).',
      ],
      realWorld: ['ES6 Proxy object (intercept property access)', 'Angular lazy-loaded routes (virtual proxy)', 'Service worker caching API responses', 'CDN as proxy caching origin server responses'],
      codeKey: 'proxy',
    },
    // ── Behavioral ───────────────────────────────────────────
    {
      id: 'observer', name: 'Observer', category: 'Behavioral', icon: '📡',
      intent: 'Defines a one-to-many dependency so that when one object changes state, all its dependents are notified and updated automatically.',
      participants: ['Subject (Publisher) — maintains a list of observers, notifies them on change.', 'Observer (Subscriber) — interface with an update() method.', 'ConcreteObserver — reacts to Subject\'s notifications.'],
      whenToUse: [
        'Changes to one object require updating others, and you don\'t know how many.',
        'Event-driven systems where decoupling is essential.',
        'Implementing distributed event-handling systems.',
      ],
      realWorld: ['RxJS Observables / Subject', 'Angular EventEmitter and @Output()', 'DOM addEventListener', 'Redux / NgRx store subscriptions'],
      codeKey: 'observer', interactive: true,
    },
    {
      id: 'strategy', name: 'Strategy', category: 'Behavioral', icon: '♟️',
      intent: 'Defines a family of algorithms, encapsulates each one, and makes them interchangeable. Lets the algorithm vary independently from clients that use it.',
      participants: ['Context — uses a Strategy, can switch at runtime.', 'Strategy — interface common to all algorithms.', 'ConcreteStrategy A/B/C — each algorithm variant.'],
      whenToUse: [
        'Swapping algorithms or behaviours at runtime.',
        'Avoiding conditionals selecting different algorithm variants.',
        'Isolating algorithm logic from the class that uses it.',
      ],
      realWorld: ['Sorting strategies (bubble, quick, merge)', 'Payment strategies (card, PayPal, crypto)', 'Compression strategies (gzip, brotli, zstd)', 'Auth strategies (Passport.js — local, JWT, OAuth)'],
      codeKey: 'strategy', interactive: true,
    },
    {
      id: 'command', name: 'Command', category: 'Behavioral', icon: '📋',
      intent: 'Encapsulates a request as an object, allowing parameterisation, queuing, logging, and undo/redo operations.',
      participants: ['Invoker — triggers commands without knowing the receiver.', 'Command — interface with execute() / undo().', 'ConcreteCommand — binds a Receiver with an action.', 'Receiver — the object that actually performs the work.'],
      whenToUse: [
        'Implementing undo/redo functionality.',
        'Queuing or scheduling operations.',
        'Decoupling the sender of a request from its receiver.',
      ],
      realWorld: ['Redux / NgRx actions (dispatch → reducer)', 'Database migrations (each has up() and down())', 'Text editor undo stack', 'Job queues (BullMQ, SQS messages)'],
      codeKey: 'command',
    },
    {
      id: 'state', name: 'State', category: 'Behavioral', icon: '🚦',
      intent: 'Allows an object to alter its behaviour when its internal state changes. The object will appear to change its class.',
      participants: ['Context — maintains a reference to current State, delegates behaviour.', 'State — interface declaring state-specific behaviour.', 'ConcreteState A/B/C — implements behaviour for each state.'],
      whenToUse: [
        'An object\'s behaviour depends on its state and must change at runtime.',
        'Eliminating large conditionals based on state.',
        'Implementing finite state machines.',
      ],
      realWorld: ['Order state machine (pending → paid → shipped → delivered)', 'Traffic light controller', 'Media player (stopped / playing / paused)', 'XState state machines'],
      codeKey: 'state',
    },
  ];

  // ── Code snippets ──────────────────────────────────────────
  readonly codes: Record<string, string> = {
    singleton: `class DatabasePool {
  private static instance: DatabasePool;
  private pool: Connection[] = [];

  private constructor() {
    this.pool = createConnections(10);   // expensive
  }

  static getInstance(): DatabasePool {
    if (!DatabasePool.instance) {
      DatabasePool.instance = new DatabasePool();
    }
    return DatabasePool.instance;
  }

  query(sql: string) { /* ... */ }
}

// Always the same object
const a = DatabasePool.getInstance();
const b = DatabasePool.getInstance();
console.log(a === b);  // true`,

    factory: `interface Notifier { send(msg: string): void; }

class EmailNotifier implements Notifier {
  send(msg: string) { console.log(\`Email: \${msg}\`); }
}
class SmsNotifier implements Notifier {
  send(msg: string) { console.log(\`SMS: \${msg}\`); }
}
class PushNotifier implements Notifier {
  send(msg: string) { console.log(\`Push: \${msg}\`); }
}

function createNotifier(type: 'email' | 'sms' | 'push'): Notifier {
  const map = { email: EmailNotifier, sms: SmsNotifier, push: PushNotifier };
  return new map[type]();
}

const n = createNotifier('email');
n.send('Welcome!');  // Email: Welcome!`,

    builder: `class QueryBuilder {
  private table = '';
  private conditions: string[] = [];
  private _limit = 100;

  from(table: string): this { this.table = table; return this; }
  where(cond: string):  this { this.conditions.push(cond); return this; }
  limit(n: number):     this { this._limit = n; return this; }

  build(): string {
    const where = this.conditions.length
      ? \` WHERE \${this.conditions.join(' AND ')}\`
      : '';
    return \`SELECT * FROM \${this.table}\${where} LIMIT \${this._limit}\`;
  }
}

const sql = new QueryBuilder()
  .from('orders')
  .where('status = "paid"')
  .where('total > 100')
  .limit(25)
  .build();
// SELECT * FROM orders WHERE status = "paid" AND total > 100 LIMIT 25`,

    prototype: `interface Cloneable<T> { clone(): T; }

class UserSettings implements Cloneable<UserSettings> {
  constructor(
    public theme: string,
    public language: string,
    public notifications: boolean[]
  ) {}

  clone(): UserSettings {
    return new UserSettings(
      this.theme,
      this.language,
      [...this.notifications],   // deep copy array
    );
  }
}

const defaults = new UserSettings('dark', 'en', [true, false, true]);
const alice    = defaults.clone();
alice.theme    = 'light';        // doesn't affect defaults

console.log(defaults.theme);    // 'dark'
console.log(alice.theme);       // 'light'`,

    adapter: `// Legacy payment API — incompatible interface
class LegacyPaymentGateway {
  processPayment(amount: number, cardNum: string): boolean { return true; }
}

// What our system expects
interface PaymentProcessor {
  charge(cents: number, token: string): Promise<boolean>;
}

// Adapter wraps legacy in expected interface
class LegacyPaymentAdapter implements PaymentProcessor {
  constructor(private legacy: LegacyPaymentGateway) {}

  async charge(cents: number, token: string): Promise<boolean> {
    const dollars = cents / 100;
    return this.legacy.processPayment(dollars, token);
  }
}

// Client code never knows about the legacy class
const processor: PaymentProcessor =
  new LegacyPaymentAdapter(new LegacyPaymentGateway());
await processor.charge(4999, 'tok_visa');`,

    decorator: `interface Logger { log(msg: string): void; }

class ConsoleLogger implements Logger {
  log(msg: string) { console.log(msg); }
}

// Decorator — wraps another Logger
class TimestampLogger implements Logger {
  constructor(private wrapped: Logger) {}
  log(msg: string) {
    this.wrapped.log(\`[\${new Date().toISOString()}] \${msg}\`);
  }
}

class PrefixLogger implements Logger {
  constructor(private wrapped: Logger, private prefix: string) {}
  log(msg: string) { this.wrapped.log(\`\${this.prefix} \${msg}\`); }
}

// Stack decorators — each wraps the previous
const logger = new PrefixLogger(
  new TimestampLogger(new ConsoleLogger()),
  '[APP]'
);
logger.log('Server started');
// [APP] [2025-01-15T10:00:00.000Z] Server started`,

    facade: `// Complex subsystem classes
class InventoryService {
  reserve(productId: string, qty: number) { /* ... */ }
}
class PaymentService {
  charge(userId: string, amount: number) { /* ... */ }
}
class EmailService {
  sendConfirmation(userId: string, orderId: string) { /* ... */ }
}

// Facade — one simple method replaces three calls
class OrderFacade {
  constructor(
    private inventory: InventoryService,
    private payment: PaymentService,
    private email: EmailService,
  ) {}

  async placeOrder(userId: string, productId: string, qty: number) {
    this.inventory.reserve(productId, qty);
    this.payment.charge(userId, qty * 29.99);
    this.email.sendConfirmation(userId, 'ORD-001');
  }
}

// Client only calls one method
const orders = new OrderFacade(
  new InventoryService(),
  new PaymentService(),
  new EmailService()
);
await orders.placeOrder('user-1', 'prod-42', 2);`,

    proxy: `interface ImageLoader { display(): string; }

class RealImage implements ImageLoader {
  constructor(private url: string) {
    console.log(\`Downloading \${url}…\`);   // expensive
  }
  display() { return \`<img src="\${this.url}">\`; }
}

// Virtual proxy — delays creation until actually needed
class LazyImage implements ImageLoader {
  private real: RealImage | null = null;

  constructor(private url: string) {}   // no download yet

  display(): string {
    if (!this.real) this.real = new RealImage(this.url);
    return this.real.display();
  }
}

const img = new LazyImage('https://cdn.example.com/photo.jpg');
// Nothing downloaded yet

console.log(img.display());
// Downloading… then returns <img> tag`,

    observer: `interface Observer { update(event: string, data: unknown): void; }

class EventBus {
  private listeners = new Map<string, Observer[]>();

  subscribe(event: string, obs: Observer) {
    const list = this.listeners.get(event) ?? [];
    this.listeners.set(event, [...list, obs]);
  }

  unsubscribe(event: string, obs: Observer) {
    const list = this.listeners.get(event) ?? [];
    this.listeners.set(event, list.filter(o => o !== obs));
  }

  publish(event: string, data: unknown) {
    (this.listeners.get(event) ?? [])
      .forEach(obs => obs.update(event, data));
  }
}

const bus = new EventBus();
const logger = { update: (e, d) => console.log(\`[\${e}]\`, d) };

bus.subscribe('order:paid', logger);
bus.publish('order:paid', { orderId: 'ORD-42', amount: 99 });
// [order:paid] { orderId: 'ORD-42', amount: 99 }`,

    strategy: `interface SortStrategy { sort(arr: number[]): number[]; }

class BubbleSort implements SortStrategy {
  sort(arr: number[]): number[] {
    const a = [...arr];
    for (let i = 0; i < a.length; i++)
      for (let j = 0; j < a.length - i - 1; j++)
        if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]];
    return a;
  }
}

class QuickSort implements SortStrategy {
  sort(arr: number[]): number[] {
    if (arr.length <= 1) return arr;
    const [pivot, ...rest] = arr;
    return [
      ...this.sort(rest.filter(x => x <= pivot)),
      pivot,
      ...this.sort(rest.filter(x => x > pivot)),
    ];
  }
}

class Sorter {
  constructor(private strategy: SortStrategy) {}
  setStrategy(s: SortStrategy) { this.strategy = s; }
  sort(arr: number[]) { return this.strategy.sort(arr); }
}

const sorter = new Sorter(new BubbleSort());
console.log(sorter.sort([5, 2, 8, 1]));    // [1, 2, 5, 8]

sorter.setStrategy(new QuickSort());
console.log(sorter.sort([5, 2, 8, 1]));    // [1, 2, 5, 8]`,

    command: `interface Command { execute(): void; undo(): void; }

class TextEditor {
  private text = '';
  getContent() { return this.text; }
  insert(str: string) { this.text += str; }
  delete(len: number) { this.text = this.text.slice(0, -len); }
}

class InsertCommand implements Command {
  constructor(private editor: TextEditor, private text: string) {}
  execute() { this.editor.insert(this.text); }
  undo()    { this.editor.delete(this.text.length); }
}

class CommandHistory {
  private stack: Command[] = [];
  execute(cmd: Command) { cmd.execute(); this.stack.push(cmd); }
  undo() { this.stack.pop()?.undo(); }
}

const editor  = new TextEditor();
const history = new CommandHistory();

history.execute(new InsertCommand(editor, 'Hello'));
history.execute(new InsertCommand(editor, ' World'));
console.log(editor.getContent());  // "Hello World"

history.undo();
console.log(editor.getContent());  // "Hello"`,

    state: `interface OrderState {
  pay(order: Order):    void;
  ship(order: Order):   void;
  deliver(order: Order): void;
}

class PendingState implements OrderState {
  pay(o: Order)     { o.setState(new PaidState());   console.log('Payment received'); }
  ship(o: Order)    { console.log('Pay first!'); }
  deliver(o: Order) { console.log('Pay first!'); }
}

class PaidState implements OrderState {
  pay(o: Order)     { console.log('Already paid'); }
  ship(o: Order)    { o.setState(new ShippedState()); console.log('Shipped!'); }
  deliver(o: Order) { console.log('Ship first!'); }
}

class ShippedState implements OrderState {
  pay(o: Order)     { console.log('Already paid'); }
  ship(o: Order)    { console.log('Already shipped'); }
  deliver(o: Order) { o.setState(new DeliveredState()); console.log('Delivered!'); }
}

class DeliveredState implements OrderState {
  pay(o: Order)     { console.log('Order complete'); }
  ship(o: Order)    { console.log('Order complete'); }
  deliver(o: Order) { console.log('Order complete'); }
}

class Order {
  private state: OrderState = new PendingState();
  setState(s: OrderState) { this.state = s; }
  pay()     { this.state.pay(this); }
  ship()    { this.state.ship(this); }
  deliver() { this.state.deliver(this); }
}`,
  };

  // ── Interactive: Singleton ─────────────────────────────────
  private _singletonId = Math.random().toString(36).slice(2, 8).toUpperCase();
  singletonCallCount = 0;
  singletonLog: string[] = [];

  callGetInstance(): void {
    this.singletonCallCount++;
    this.singletonLog = [
      ...this.singletonLog.slice(-4),
      `Call #${this.singletonCallCount} → instance id: ${this._singletonId}`,
    ];
  }

  resetSingleton(): void {
    this.singletonCallCount = 0;
    this.singletonLog = [];
  }

  // ── Interactive: Observer ──────────────────────────────────
  obsSubscribers: ObsSubscriber[] = [
    { id: 1, name: 'EmailService',     active: true,  lastEvent: '' },
    { id: 2, name: 'AnalyticsService', active: true,  lastEvent: '' },
    { id: 3, name: 'AuditLogger',      active: false, lastEvent: '' },
  ];
  obsEvents = ['user:login', 'order:paid', 'item:added'];
  selectedObsEvent = 'user:login';
  obsLog: string[] = [];

  toggleObsSubscriber(sub: ObsSubscriber): void {
    sub.active = !sub.active;
  }

  publishObsEvent(): void {
    const ev = this.selectedObsEvent;
    const active = this.obsSubscribers.filter(s => s.active);
    active.forEach(s => {
      s.lastEvent = ev;
      setTimeout(() => { s.lastEvent = ''; }, 1800);
    });
    const names = active.map(s => s.name).join(', ') || 'nobody';
    this.obsLog = [
      ...this.obsLog.slice(-4),
      `publish("${ev}") → notified: ${names}`,
    ];
  }

  // ── Interactive: Strategy ──────────────────────────────────
  strategyInput = '8 3 5 1 9 2 7 4 6';
  strategySelected: SortStrategy = 'bubble';
  strategyResult: number[] = [];
  strategySteps: string[] = [];
  strategyRan = false;

  runStrategy(): void {
    const arr = this.strategyInput.split(/\s+/).map(Number).filter(n => !isNaN(n));
    this.strategySteps = [];
    this.strategyRan = true;

    if (this.strategySelected === 'bubble') {
      const a = [...arr];
      let swaps = 0;
      for (let i = 0; i < a.length; i++)
        for (let j = 0; j < a.length - i - 1; j++)
          if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swaps++; }
      this.strategyResult = a;
      this.strategySteps = [`Bubble Sort: ${swaps} swaps across ${a.length} passes`, `Result: [${a.join(', ')}]`];
    } else if (this.strategySelected === 'insertion') {
      const a = [...arr];
      let shifts = 0;
      for (let i = 1; i < a.length; i++) {
        const key = a[i]; let j = i - 1;
        while (j >= 0 && a[j] > key) { a[j + 1] = a[j]; j--; shifts++; }
        a[j + 1] = key;
      }
      this.strategyResult = a;
      this.strategySteps = [`Insertion Sort: ${shifts} shifts`, `Result: [${a.join(', ')}]`];
    } else {
      const quick = (a: number[]): number[] => {
        if (a.length <= 1) return a;
        const [p, ...r] = a;
        return [...quick(r.filter(x => x <= p)), p, ...quick(r.filter(x => x > p))];
      };
      this.strategyResult = quick(arr);
      this.strategySteps = [`Quick Sort: divide & conquer, O(n log n) average`, `Result: [${this.strategyResult.join(', ')}]`];
    }
  }

  resetStrategy(): void {
    this.strategyResult = [];
    this.strategySteps = [];
    this.strategyRan = false;
    this.strategyInput = '8 3 5 1 9 2 7 4 6';
  }

  // ── Helpers ────────────────────────────────────────────────
  get visiblePatterns(): PatternDef[] {
    return this.patterns.filter(p => p.category === this.activeCategory);
  }

  categoryCount(cat: Category): number {
    return this.patterns.filter(p => p.category === cat).length;
  }

  categoryColor(cat: Category): string {
    return { Creational: '#7c3aed', Structural: '#2563eb', Behavioral: '#d97706' }[cat];
  }

  categoryIcon(cat: Category): string {
    return { Creational: '🏗️', Structural: '🔩', Behavioral: '🔄' }[cat];
  }
}
