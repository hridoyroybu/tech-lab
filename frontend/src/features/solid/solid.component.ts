import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

export type PrincipleId = 'S' | 'O' | 'L' | 'I' | 'D';

export interface Principle {
  id: PrincipleId;
  letter: string;
  name: string;
  tagline: string;
  definition: string;
  symptom: string;       // how you recognise a violation
  benefit: string;       // what fixing it gives you
  realWorld: string[];
  badLabel: string;
  goodLabel: string;
  badCodeKey: string;
  goodCodeKey: string;
}

@Component({
  selector: 'app-solid',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './solid.component.html',
  styleUrl: './solid.component.scss',
})
export class SolidComponent {

  readonly principles: Principle[] = [
    {
      id: 'S', letter: 'S', name: 'Single Responsibility', tagline: 'A class should have one, and only one, reason to change.',
      definition: 'Every module, class, or function should be responsible for a single part of the program\'s functionality. If a class has multiple responsibilities, a change to one responsibility may break the others.',
      symptom: 'Your User class handles auth, sends emails, formats dates, and writes to the DB — a bug fix in email formatting breaks the auth tests.',
      benefit: 'Smaller, focused classes. Changes are isolated. Tests are fast and specific.',
      realWorld: ['Express route handler vs service vs repository', 'Angular component vs service vs pipe', 'OrderService (business logic) ≠ OrderRepository (DB) ≠ OrderEmailer (notifications)'],
      badLabel: 'User class does everything', goodLabel: 'Three focused classes',
      badCodeKey: 'srp_bad', goodCodeKey: 'srp_good',
    },
    {
      id: 'O', letter: 'O', name: 'Open / Closed', tagline: 'Open for extension, closed for modification.',
      definition: 'Software entities should be open for extension (you can add new behaviour) but closed for modification (you don\'t change existing, tested code). New features are added by adding new code, not editing old code.',
      symptom: 'Every time you add a new payment method you open PaymentProcessor and add another else-if branch — risking regressions in Stripe every time you add PayPal.',
      benefit: 'Add features without touching (and retesting) existing code. Reduces regression risk.',
      realWorld: ['Strategy pattern — add new sort algorithm without touching Sorter', 'Express middleware — add logging without modifying route handlers', 'Angular pipes — add custom pipe without modifying existing pipes'],
      badLabel: 'if/else grows with every new type', goodLabel: 'Extend via interface, never modify',
      badCodeKey: 'ocp_bad', goodCodeKey: 'ocp_good',
    },
    {
      id: 'L', letter: 'L', name: 'Liskov Substitution', tagline: 'Subtypes must be substitutable for their base types.',
      definition: 'Objects of a subclass should be replaceable with objects of their parent class without breaking the program. If you have to check the concrete type before using a base-class reference, LSP is violated.',
      symptom: 'ReadonlyFile extends File and throws an exception on write() — code expecting a File breaks when it receives a ReadonlyFile.',
      benefit: 'Polymorphism actually works. No surprise exceptions from subclasses. Hierarchies are trustworthy.',
      realWorld: ['Collection interfaces — List, Set, Queue are substitutable', 'Angular ControlValueAccessor — custom inputs behave like native inputs', 'HTTP adapters — MockHttpClient is substitutable for HttpClient in tests'],
      badLabel: 'Subclass breaks the contract', goodLabel: 'Subclass honours the contract',
      badCodeKey: 'lsp_bad', goodCodeKey: 'lsp_good',
    },
    {
      id: 'I', letter: 'I', name: 'Interface Segregation', tagline: 'Clients should not be forced to depend on interfaces they don\'t use.',
      definition: 'Prefer many small, focused interfaces over one large general-purpose interface. A class implementing an interface should only need to implement methods it actually uses.',
      symptom: 'A ReportPrinter implements a fat Worker interface and must provide empty implementations for eat() and sleep() — methods that make no sense for it.',
      benefit: 'Classes only know about the methods they use. Smaller interfaces are easier to implement, mock, and understand.',
      realWorld: ['Angular OnInit / OnDestroy / OnChanges — implement only what you need', 'Passport.js strategies — each implements only authenticate()', 'Repository pattern — ReadRepository vs WriteRepository'],
      badLabel: 'One fat interface forces empty stubs', goodLabel: 'Focused interfaces, implement what you need',
      badCodeKey: 'isp_bad', goodCodeKey: 'isp_good',
    },
    {
      id: 'D', letter: 'D', name: 'Dependency Inversion', tagline: 'Depend on abstractions, not concrete implementations.',
      definition: 'High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details — details should depend on abstractions.',
      symptom: 'OrderService creates new MySQLRepository() inside its constructor — you can\'t swap the database, test without hitting MySQL, or reuse OrderService with a different persistence layer.',
      benefit: 'Swap implementations without touching high-level code. Test high-level modules with mock dependencies. Decouple layers.',
      realWorld: ['Angular DI — inject HttpClient, not new XMLHttpRequest()', 'Node.js — inject a Logger interface, not console.log directly', 'Jest — inject mock repositories, not real database connections'],
      badLabel: 'Hard-coded concrete dependency', goodLabel: 'Depend on abstraction, inject implementation',
      badCodeKey: 'dip_bad', goodCodeKey: 'dip_good',
    },
  ];

  activeId: PrincipleId = 'S';
  showGood: Record<PrincipleId, boolean> = { S: false, O: false, L: false, I: false, D: false };

  get activePrinciple(): Principle {
    return this.principles.find(p => p.id === this.activeId)!;
  }

  toggle(id: PrincipleId): void { this.showGood[id] = !this.showGood[id]; }

  // ── Code snippets ──────────────────────────────────────────
  readonly codes: Record<string, string> = {

    srp_bad: `// ❌ One class, too many reasons to change
class User {
  constructor(public name: string, public email: string) {}

  // Reason 1: business logic
  isAdmin(): boolean { return this.email.endsWith('@corp.com'); }

  // Reason 2: persistence
  save(): void {
    db.query('INSERT INTO users VALUES (?, ?)', [this.name, this.email]);
  }

  // Reason 3: notification
  sendWelcomeEmail(): void {
    mailer.send(this.email, 'Welcome, ' + this.name);
  }

  // Reason 4: formatting
  toDisplayString(): string {
    return this.name.toUpperCase() + ' <' + this.email + '>';
  }
}`,

    srp_good: `// ✅ Each class has one reason to change

class User {
  constructor(public name: string, public email: string) {}
  isAdmin() { return this.email.endsWith('@corp.com'); }
}

class UserRepository {
  save(user: User): void {
    db.query('INSERT INTO users VALUES (?, ?)', [user.name, user.email]);
  }
}

class UserMailer {
  sendWelcome(user: User): void {
    mailer.send(user.email, 'Welcome, ' + user.name);
  }
}

class UserFormatter {
  toDisplay(user: User): string {
    return user.name.toUpperCase() + ' <' + user.email + '>';
  }
}`,

    ocp_bad: `// ❌ Every new payment type requires editing this class
class PaymentProcessor {
  process(type: string, amount: number): void {
    if (type === 'stripe') {
      // stripe logic…
    } else if (type === 'paypal') {
      // paypal logic…
    } else if (type === 'crypto') {
      // must modify tested code ← danger
    }
    // adding 'bank-transfer' means opening this file again
  }
}`,

    ocp_good: `// ✅ Add new payment methods without touching PaymentProcessor
interface PaymentMethod {
  process(amount: number): Promise<void>;
}

class StripePayment implements PaymentMethod {
  async process(amount: number) { /* stripe SDK */ }
}

class PayPalPayment implements PaymentMethod {
  async process(amount: number) { /* paypal SDK */ }
}

// New method — zero changes to existing code
class CryptoPayment implements PaymentMethod {
  async process(amount: number) { /* crypto wallet */ }
}

class PaymentProcessor {
  constructor(private method: PaymentMethod) {}
  process(amount: number) { return this.method.process(amount); }
}`,

    lsp_bad: `// ❌ ReadOnlyFile throws on write — breaks code expecting File
class File {
  write(data: string): void {
    fs.writeFileSync(this.path, data);
  }
}

class ReadOnlyFile extends File {
  write(data: string): void {
    throw new Error('Cannot write to a read-only file!');
    // ↑ Any code using File will crash if handed a ReadOnlyFile
  }
}

function processFile(file: File, content: string) {
  file.write(content);  // 💥 if file is ReadOnlyFile
}`,

    lsp_good: `// ✅ Separate interfaces — no broken contract
interface Readable {
  read(): string;
}

interface Writable {
  write(data: string): void;
}

class ReadWriteFile implements Readable, Writable {
  read()             { return fs.readFileSync(this.path, 'utf8'); }
  write(data: string) { fs.writeFileSync(this.path, data); }
}

class ReadOnlyFile implements Readable {
  read() { return fs.readFileSync(this.path, 'utf8'); }
  // No write() — the interface doesn't require it
}

function processWritable(file: Writable, content: string) {
  file.write(content);  // ✅ TypeScript won't accept ReadOnlyFile here
}`,

    isp_bad: `// ❌ Fat interface forces empty/invalid implementations
interface Worker {
  work(): void;
  eat(): void;   // robots don't eat
  sleep(): void; // robots don't sleep
}

class HumanWorker implements Worker {
  work()  { console.log('working'); }
  eat()   { console.log('eating'); }
  sleep() { console.log('sleeping'); }
}

class RobotWorker implements Worker {
  work()  { console.log('working'); }
  eat()   { /* meaningless stub — ISP violation */ }
  sleep() { /* meaningless stub — ISP violation */ }
}`,

    isp_good: `// ✅ Focused interfaces — implement only what makes sense
interface Workable  { work(): void; }
interface Eatable   { eat(): void; }
interface Sleepable { sleep(): void; }

class HumanWorker implements Workable, Eatable, Sleepable {
  work()  { console.log('working'); }
  eat()   { console.log('eating'); }
  sleep() { console.log('sleeping'); }
}

class RobotWorker implements Workable {
  work() { console.log('working'); }
  // No eat() or sleep() — not forced to implement them
}

function startShift(worker: Workable) {
  worker.work();  // works for both Human and Robot
}`,

    dip_bad: `// ❌ OrderService hard-codes a MySQL dependency
class MySQLOrderRepository {
  save(order: Order): void { /* mysql INSERT */ }
  findById(id: string): Order { /* mysql SELECT */ return {} as Order; }
}

class OrderService {
  // ↓ Hard dependency — can't swap, can't test without MySQL
  private repo = new MySQLOrderRepository();

  placeOrder(order: Order): void {
    // validate…
    this.repo.save(order);
  }
}

// Testing requires a real database connection 😬`,

    dip_good: `// ✅ Depend on the abstraction; inject the implementation
interface OrderRepository {
  save(order: Order): void;
  findById(id: string): Order | null;
}

// High-level module depends on the interface
class OrderService {
  constructor(private repo: OrderRepository) {}

  placeOrder(order: Order): void {
    // validate…
    this.repo.save(order);
  }
}

// Production: inject MySQL
const service = new OrderService(new MySQLOrderRepository());

// Test: inject a fast in-memory mock — no DB needed
const mockRepo: OrderRepository = {
  save: jest.fn(),
  findById: jest.fn().mockReturnValue(null),
};
const testService = new OrderService(mockRepo);`,
  };
}
