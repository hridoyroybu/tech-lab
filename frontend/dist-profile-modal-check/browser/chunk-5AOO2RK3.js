import{a as R}from"./chunk-5ZUZOPLA.js";import{Aa as h,Ha as S,Ia as E,O as i,aa as x,ca as _,ea as y,fa as v,ga as O,ha as k,ja as g,ka as b,l as M,la as t,ma as n,na as P,oa as C,ob as F,pa as u,qa as s,t as m,u as f,ya as r,za as d}from"./chunk-MBLZB6XS.js";import"./chunk-EH2LGOXC.js";import"./chunk-YDOPGCYI.js";import"./chunk-LV7Y7JYD.js";var w=(o,l)=>l.id,I=()=>["Architecture","SOLID Principles"];function L(o,l){if(o&1){let e=C();t(0,"button",8),u("click",function(){let c=m(e).$implicit,p=s();return f(p.activeId=c.id)}),t(1,"span",9),r(2),n(),t(3,"span",10),r(4),n()()}if(o&2){let e=l.$implicit,a=s();y("active",a.activeId===e.id),i(2),d(e.letter),i(2),d(e.name)}}function W(o,l){if(o&1&&(t(0,"pre",26),P(1,"code",31),n()),o&2){let e=s(2).$implicit,a=s();i(),_("textContent",a.codes[e.badCodeKey])}}function T(o,l){if(o&1&&(t(0,"pre",32),P(1,"code",31),n()),o&2){let e=s(2).$implicit,a=s();i(),_("textContent",a.codes[e.goodCodeKey])}}function D(o,l){if(o&1&&(t(0,"span",30),r(1),n()),o&2){let e=l.$implicit;i(),d(e)}}function A(o,l){if(o&1){let e=C();t(0,"div",12)(1,"div",13)(2,"div",14),r(3),n(),t(4,"div",15)(5,"h2",16),r(6),n(),t(7,"p",17),r(8),n()()(),t(9,"div",18)(10,"p"),r(11),n()(),t(12,"div",19)(13,"div",20)(14,"span",21),r(15,"\u{1F6A8} Symptom of violation"),n(),t(16,"p"),r(17),n()(),t(18,"div",22)(19,"span",21),r(20,"\u2705 Benefit of following it"),n(),t(21,"p"),r(22),n()()(),t(23,"div",23)(24,"div",24)(25,"button",25),u("click",function(){m(e);let c=s().$implicit,p=s();return f(p.showGood[c.id]=!1)}),r(26),n(),t(27,"button",25),u("click",function(){m(e);let c=s().$implicit,p=s();return f(p.showGood[c.id]=!0)}),r(28),n()(),x(29,W,2,1,"pre",26)(30,T,2,1),n(),t(31,"div",27)(32,"span",28),r(33,"Real-world examples"),n(),t(34,"div",29),g(35,D,2,1,"span",30,k),n()()()}if(o&2){let e=s().$implicit,a=s();v("card-"+e.id.toLowerCase()),i(3),d(e.letter),i(3),h("",e.name," Principle"),i(2),h('"',e.tagline,'"'),i(3),d(e.definition),i(6),d(e.symptom),i(5),d(e.benefit),i(3),y("bad-active",!a.showGood[e.id]),i(),h(" \u274C ",e.badLabel," "),i(),y("good-active",a.showGood[e.id]),i(),h(" \u2705 ",e.goodLabel," "),i(),O(29,a.showGood[e.id]?30:29),i(6),b(e.realWorld)}}function z(o,l){if(o&1&&x(0,A,37,15,"div",11),o&2){let e=l.$implicit,a=s();O(0,a.activeId===e.id?0:-1)}}function j(o,l){if(o&1){let e=C();t(0,"div",33),u("click",function(){let c=m(e).$implicit,p=s();return f(p.activeId=c.id)}),t(1,"div",34),r(2),n(),t(3,"div",35)(4,"strong"),r(5),n(),t(6,"p"),r(7),n()()()}if(o&2){let e=l.$implicit;v("ref-"+e.id.toLowerCase()),i(2),d(e.letter),i(3),d(e.name),i(2),d(e.tagline)}}var U=(()=>{class o{constructor(){this.principles=[{id:"S",letter:"S",name:"Single Responsibility",tagline:"A class should have one, and only one, reason to change.",definition:"Every module, class, or function should be responsible for a single part of the program's functionality. If a class has multiple responsibilities, a change to one responsibility may break the others.",symptom:"Your User class handles auth, sends emails, formats dates, and writes to the DB \u2014 a bug fix in email formatting breaks the auth tests.",benefit:"Smaller, focused classes. Changes are isolated. Tests are fast and specific.",realWorld:["Express route handler vs service vs repository","Angular component vs service vs pipe","OrderService (business logic) \u2260 OrderRepository (DB) \u2260 OrderEmailer (notifications)"],badLabel:"User class does everything",goodLabel:"Three focused classes",badCodeKey:"srp_bad",goodCodeKey:"srp_good"},{id:"O",letter:"O",name:"Open / Closed",tagline:"Open for extension, closed for modification.",definition:"Software entities should be open for extension (you can add new behaviour) but closed for modification (you don't change existing, tested code). New features are added by adding new code, not editing old code.",symptom:"Every time you add a new payment method you open PaymentProcessor and add another else-if branch \u2014 risking regressions in Stripe every time you add PayPal.",benefit:"Add features without touching (and retesting) existing code. Reduces regression risk.",realWorld:["Strategy pattern \u2014 add new sort algorithm without touching Sorter","Express middleware \u2014 add logging without modifying route handlers","Angular pipes \u2014 add custom pipe without modifying existing pipes"],badLabel:"if/else grows with every new type",goodLabel:"Extend via interface, never modify",badCodeKey:"ocp_bad",goodCodeKey:"ocp_good"},{id:"L",letter:"L",name:"Liskov Substitution",tagline:"Subtypes must be substitutable for their base types.",definition:"Objects of a subclass should be replaceable with objects of their parent class without breaking the program. If you have to check the concrete type before using a base-class reference, LSP is violated.",symptom:"ReadonlyFile extends File and throws an exception on write() \u2014 code expecting a File breaks when it receives a ReadonlyFile.",benefit:"Polymorphism actually works. No surprise exceptions from subclasses. Hierarchies are trustworthy.",realWorld:["Collection interfaces \u2014 List, Set, Queue are substitutable","Angular ControlValueAccessor \u2014 custom inputs behave like native inputs","HTTP adapters \u2014 MockHttpClient is substitutable for HttpClient in tests"],badLabel:"Subclass breaks the contract",goodLabel:"Subclass honours the contract",badCodeKey:"lsp_bad",goodCodeKey:"lsp_good"},{id:"I",letter:"I",name:"Interface Segregation",tagline:"Clients should not be forced to depend on interfaces they don't use.",definition:"Prefer many small, focused interfaces over one large general-purpose interface. A class implementing an interface should only need to implement methods it actually uses.",symptom:"A ReportPrinter implements a fat Worker interface and must provide empty implementations for eat() and sleep() \u2014 methods that make no sense for it.",benefit:"Classes only know about the methods they use. Smaller interfaces are easier to implement, mock, and understand.",realWorld:["Angular OnInit / OnDestroy / OnChanges \u2014 implement only what you need","Passport.js strategies \u2014 each implements only authenticate()","Repository pattern \u2014 ReadRepository vs WriteRepository"],badLabel:"One fat interface forces empty stubs",goodLabel:"Focused interfaces, implement what you need",badCodeKey:"isp_bad",goodCodeKey:"isp_good"},{id:"D",letter:"D",name:"Dependency Inversion",tagline:"Depend on abstractions, not concrete implementations.",definition:"High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details \u2014 details should depend on abstractions.",symptom:"OrderService creates new MySQLRepository() inside its constructor \u2014 you can't swap the database, test without hitting MySQL, or reuse OrderService with a different persistence layer.",benefit:"Swap implementations without touching high-level code. Test high-level modules with mock dependencies. Decouple layers.",realWorld:["Angular DI \u2014 inject HttpClient, not new XMLHttpRequest()","Node.js \u2014 inject a Logger interface, not console.log directly","Jest \u2014 inject mock repositories, not real database connections"],badLabel:"Hard-coded concrete dependency",goodLabel:"Depend on abstraction, inject implementation",badCodeKey:"dip_bad",goodCodeKey:"dip_good"}],this.activeId="S",this.showGood={S:!1,O:!1,L:!1,I:!1,D:!1},this.codes={srp_bad:`// \u274C One class, too many reasons to change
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
}`,srp_good:`// \u2705 Each class has one reason to change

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
}`,ocp_bad:`// \u274C Every new payment type requires editing this class
class PaymentProcessor {
  process(type: string, amount: number): void {
    if (type === 'stripe') {
      // stripe logic\u2026
    } else if (type === 'paypal') {
      // paypal logic\u2026
    } else if (type === 'crypto') {
      // must modify tested code \u2190 danger
    }
    // adding 'bank-transfer' means opening this file again
  }
}`,ocp_good:`// \u2705 Add new payment methods without touching PaymentProcessor
interface PaymentMethod {
  process(amount: number): Promise<void>;
}

class StripePayment implements PaymentMethod {
  async process(amount: number) { /* stripe SDK */ }
}

class PayPalPayment implements PaymentMethod {
  async process(amount: number) { /* paypal SDK */ }
}

// New method \u2014 zero changes to existing code
class CryptoPayment implements PaymentMethod {
  async process(amount: number) { /* crypto wallet */ }
}

class PaymentProcessor {
  constructor(private method: PaymentMethod) {}
  process(amount: number) { return this.method.process(amount); }
}`,lsp_bad:`// \u274C ReadOnlyFile throws on write \u2014 breaks code expecting File
class File {
  write(data: string): void {
    fs.writeFileSync(this.path, data);
  }
}

class ReadOnlyFile extends File {
  write(data: string): void {
    throw new Error('Cannot write to a read-only file!');
    // \u2191 Any code using File will crash if handed a ReadOnlyFile
  }
}

function processFile(file: File, content: string) {
  file.write(content);  // \u{1F4A5} if file is ReadOnlyFile
}`,lsp_good:`// \u2705 Separate interfaces \u2014 no broken contract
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
  // No write() \u2014 the interface doesn't require it
}

function processWritable(file: Writable, content: string) {
  file.write(content);  // \u2705 TypeScript won't accept ReadOnlyFile here
}`,isp_bad:`// \u274C Fat interface forces empty/invalid implementations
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
  eat()   { /* meaningless stub \u2014 ISP violation */ }
  sleep() { /* meaningless stub \u2014 ISP violation */ }
}`,isp_good:`// \u2705 Focused interfaces \u2014 implement only what makes sense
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
  // No eat() or sleep() \u2014 not forced to implement them
}

function startShift(worker: Workable) {
  worker.work();  // works for both Human and Robot
}`,dip_bad:`// \u274C OrderService hard-codes a MySQL dependency
class MySQLOrderRepository {
  save(order: Order): void { /* mysql INSERT */ }
  findById(id: string): Order { /* mysql SELECT */ return {} as Order; }
}

class OrderService {
  // \u2193 Hard dependency \u2014 can't swap, can't test without MySQL
  private repo = new MySQLOrderRepository();

  placeOrder(order: Order): void {
    // validate\u2026
    this.repo.save(order);
  }
}

// Testing requires a real database connection \u{1F62C}`,dip_good:`// \u2705 Depend on the abstraction; inject the implementation
interface OrderRepository {
  save(order: Order): void;
  findById(id: string): Order | null;
}

// High-level module depends on the interface
class OrderService {
  constructor(private repo: OrderRepository) {}

  placeOrder(order: Order): void {
    // validate\u2026
    this.repo.save(order);
  }
}

// Production: inject MySQL
const service = new OrderService(new MySQLOrderRepository());

// Test: inject a fast in-memory mock \u2014 no DB needed
const mockRepo: OrderRepository = {
  save: jest.fn(),
  findById: jest.fn().mockReturnValue(null),
};
const testService = new OrderService(mockRepo);`}}get activePrinciple(){return this.principles.find(e=>e.id===this.activeId)}toggle(e){this.showGood[e]=!this.showGood[e]}static{this.\u0275fac=function(a){return new(a||o)}}static{this.\u0275cmp=M({type:o,selectors:[["app-solid"]],standalone:!0,features:[S],decls:21,vars:2,consts:[[1,"solid-page"],["title","\u{1F3D7}\uFE0F SOLID Principles",3,"breadcrumbs"],[1,"principle-nav"],[1,"nav-btn",3,"active"],[1,"ref-section"],[1,"ref-heading"],[1,"ref-grid"],["role","button",1,"ref-card",3,"class"],[1,"nav-btn",3,"click"],[1,"nav-letter"],[1,"nav-name"],[1,"principle-card",3,"class"],[1,"principle-card"],[1,"p-header"],[1,"p-letter-badge"],[1,"p-title-group"],[1,"p-name"],[1,"p-tagline"],[1,"p-definition"],[1,"sb-grid"],[1,"symptom-box"],[1,"sb-label"],[1,"benefit-box"],[1,"code-section"],[1,"code-toggle-bar"],[1,"toggle-btn",3,"click"],[1,"code-block","code-bad"],[1,"real-world-section"],[1,"rw-label"],[1,"rw-chips"],[1,"rw-chip"],[3,"textContent"],[1,"code-block","code-good"],["role","button",1,"ref-card",3,"click"],[1,"ref-letter"],[1,"ref-body"]],template:function(a,c){a&1&&(t(0,"div",0)(1,"app-page-header",1)(2,"p"),r(3,"Five object-oriented design principles that make code easier to maintain, extend, and test. Each card shows a "),t(4,"strong"),r(5,"bad example"),n(),r(6," and a "),t(7,"strong"),r(8,"good example"),n(),r(9," \u2014 click the toggle to switch between them."),n()(),t(10,"div",2),g(11,L,5,4,"button",3,w),n(),g(13,z,1,1,null,null,w),t(15,"section",4)(16,"h2",5),r(17,"All five principles at a glance"),n(),t(18,"div",6),g(19,j,8,5,"div",7,w),n()()()),a&2&&(i(),_("breadcrumbs",E(1,I)),i(10),b(c.principles),i(2),b(c.principles),i(6),b(c.principles))},dependencies:[F,R],styles:[".solid-page[_ngcontent-%COMP%]{max-width:920px;margin:0 auto;display:flex;flex-direction:column;gap:1.5rem}.principle-nav[_ngcontent-%COMP%]{display:flex;gap:.5rem;flex-wrap:wrap}.nav-btn[_ngcontent-%COMP%]{flex:1;min-width:120px;display:flex;flex-direction:column;align-items:center;gap:.2rem;padding:.65rem .75rem;background:#fff;border:2px solid #e2e8f0;border-radius:10px;cursor:pointer;transition:all .15s}.nav-btn[_ngcontent-%COMP%]:hover{border-color:#94a3b8}.nav-btn.active[_ngcontent-%COMP%]{border-color:currentColor;background:#fafafa}.nav-btn[_ngcontent-%COMP%]:nth-child(1).active{color:#7c3aed;border-color:#7c3aed;background:#f5f3ff}.nav-btn[_ngcontent-%COMP%]:nth-child(2).active{color:#2563eb;border-color:#2563eb;background:#eff6ff}.nav-btn[_ngcontent-%COMP%]:nth-child(3).active{color:#16a34a;border-color:#16a34a;background:#f0fdf4}.nav-btn[_ngcontent-%COMP%]:nth-child(4).active{color:#0891b2;border-color:#0891b2;background:#ecfeff}.nav-btn[_ngcontent-%COMP%]:nth-child(5).active{color:#d97706;border-color:#d97706;background:#fffbeb}.nav-letter[_ngcontent-%COMP%]{font-size:1.5rem;font-weight:900;line-height:1}.nav-name[_ngcontent-%COMP%]{font-size:.68rem;font-weight:600;color:#64748b;text-align:center}.principle-card[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:1.75rem;display:flex;flex-direction:column;gap:1.25rem;border-top:5px solid #e2e8f0}.principle-card.card-s[_ngcontent-%COMP%]{border-top-color:#7c3aed}.principle-card.card-o[_ngcontent-%COMP%]{border-top-color:#2563eb}.principle-card.card-l[_ngcontent-%COMP%]{border-top-color:#16a34a}.principle-card.card-i[_ngcontent-%COMP%]{border-top-color:#0891b2}.principle-card.card-d[_ngcontent-%COMP%]{border-top-color:#d97706}.p-header[_ngcontent-%COMP%]{display:flex;align-items:flex-start;gap:1rem}.p-letter-badge[_ngcontent-%COMP%]{width:54px;height:54px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:900;color:#fff;flex-shrink:0}.card-s[_ngcontent-%COMP%]   .p-letter-badge[_ngcontent-%COMP%]{background:#7c3aed}.card-o[_ngcontent-%COMP%]   .p-letter-badge[_ngcontent-%COMP%]{background:#2563eb}.card-l[_ngcontent-%COMP%]   .p-letter-badge[_ngcontent-%COMP%]{background:#16a34a}.card-i[_ngcontent-%COMP%]   .p-letter-badge[_ngcontent-%COMP%]{background:#0891b2}.card-d[_ngcontent-%COMP%]   .p-letter-badge[_ngcontent-%COMP%]{background:#d97706}.p-title-group[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.2rem}.p-name[_ngcontent-%COMP%]{margin:0;font-size:1.2rem;font-weight:800;color:#0f172a}.p-tagline[_ngcontent-%COMP%]{margin:0;font-size:.88rem;color:#64748b;font-style:italic;line-height:1.5}.p-definition[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{margin:0;font-size:.9rem;color:#334155;line-height:1.7}.sb-grid[_ngcontent-%COMP%]{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}@media (max-width: 600px){.sb-grid[_ngcontent-%COMP%]{grid-template-columns:1fr}}.symptom-box[_ngcontent-%COMP%], .benefit-box[_ngcontent-%COMP%]{border-radius:8px;padding:.85rem 1rem;display:flex;flex-direction:column;gap:.35rem}.symptom-box[_ngcontent-%COMP%]   p[_ngcontent-%COMP%], .benefit-box[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{margin:0;font-size:.82rem;line-height:1.6}.symptom-box[_ngcontent-%COMP%]{background:#fff5f5;border:1px solid #fecaca}.symptom-box[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{color:#7f1d1d}.benefit-box[_ngcontent-%COMP%]{background:#f0fdf4;border:1px solid #bbf7d0}.benefit-box[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{color:#14532d}.sb-label[_ngcontent-%COMP%]{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#64748b}.code-section[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:0;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden}.code-toggle-bar[_ngcontent-%COMP%]{display:flex;background:#f8fafc;border-bottom:1px solid #e2e8f0}.toggle-btn[_ngcontent-%COMP%]{flex:1;padding:.55rem .75rem;border:none;background:none;font-size:.8rem;font-weight:600;color:#64748b;cursor:pointer;transition:all .15s;border-bottom:2px solid transparent}.toggle-btn[_ngcontent-%COMP%]:hover{color:#334155;background:#f1f5f9}.toggle-btn.bad-active[_ngcontent-%COMP%]{color:#dc2626;border-bottom-color:#dc2626;background:#fff5f5}.toggle-btn.good-active[_ngcontent-%COMP%]{color:#16a34a;border-bottom-color:#16a34a;background:#f0fdf4}.code-block[_ngcontent-%COMP%]{margin:0;padding:1.1rem 1.25rem;background:#0f172a;overflow-x:auto;font-size:.78rem;line-height:1.75;border-left:4px solid transparent}.code-block[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{color:#e2e8f0;font-family:Menlo,Fira Code,Cascadia Code,monospace;white-space:pre}.code-block.code-bad[_ngcontent-%COMP%]{border-left-color:#dc2626}.code-block.code-good[_ngcontent-%COMP%]{border-left-color:#16a34a}.real-world-section[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.5rem}.rw-label[_ngcontent-%COMP%]{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#94a3b8}.rw-chips[_ngcontent-%COMP%]{display:flex;flex-wrap:wrap;gap:.4rem}.rw-chip[_ngcontent-%COMP%]{padding:.2rem .65rem;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;font-size:.77rem;color:#475569}.ref-section[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.75rem}.ref-heading[_ngcontent-%COMP%]{margin:0;font-size:1rem;font-weight:700;color:#0f172a}.ref-grid[_ngcontent-%COMP%]{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.75rem}.ref-card[_ngcontent-%COMP%]{display:flex;gap:.75rem;align-items:flex-start;padding:.85rem 1rem;background:#fff;border:1px solid #e2e8f0;border-radius:10px;cursor:pointer;transition:all .15s;border-left:4px solid transparent}.ref-card[_ngcontent-%COMP%]:hover{border-color:#94a3b8;transform:translateY(-1px)}.ref-card.ref-s[_ngcontent-%COMP%]{border-left-color:#7c3aed}.ref-card.ref-s[_ngcontent-%COMP%]:hover{background:#f5f3ff}.ref-card.ref-o[_ngcontent-%COMP%]{border-left-color:#2563eb}.ref-card.ref-o[_ngcontent-%COMP%]:hover{background:#eff6ff}.ref-card.ref-l[_ngcontent-%COMP%]{border-left-color:#16a34a}.ref-card.ref-l[_ngcontent-%COMP%]:hover{background:#f0fdf4}.ref-card.ref-i[_ngcontent-%COMP%]{border-left-color:#0891b2}.ref-card.ref-i[_ngcontent-%COMP%]:hover{background:#ecfeff}.ref-card.ref-d[_ngcontent-%COMP%]{border-left-color:#d97706}.ref-card.ref-d[_ngcontent-%COMP%]:hover{background:#fffbeb}.ref-letter[_ngcontent-%COMP%]{font-size:1.4rem;font-weight:900;line-height:1;flex-shrink:0}.ref-s[_ngcontent-%COMP%]   .ref-letter[_ngcontent-%COMP%]{color:#7c3aed}.ref-o[_ngcontent-%COMP%]   .ref-letter[_ngcontent-%COMP%]{color:#2563eb}.ref-l[_ngcontent-%COMP%]   .ref-letter[_ngcontent-%COMP%]{color:#16a34a}.ref-i[_ngcontent-%COMP%]   .ref-letter[_ngcontent-%COMP%]{color:#0891b2}.ref-d[_ngcontent-%COMP%]   .ref-letter[_ngcontent-%COMP%]{color:#d97706}.ref-body[_ngcontent-%COMP%]{flex:1}.ref-body[_ngcontent-%COMP%]   strong[_ngcontent-%COMP%]{font-size:.85rem;color:#1e293b;font-weight:700}.ref-body[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{margin:.2rem 0 0;font-size:.77rem;color:#64748b;font-style:italic;line-height:1.4}"]})}}return o})();export{U as SolidComponent};
