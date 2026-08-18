import{b as B,c as N,f as $,j as V,k as W,l as q,p as U}from"./chunk-TJ7P27PM.js";import{a as K}from"./chunk-5ZUZOPLA.js";import{Aa as S,Ba as L,Da as k,Ea as T,Fa as D,Ha as z,Ia as A,O as r,aa as v,ca as O,da as j,ea as P,fa as E,ga as c,ha as y,ia as M,ja as _,ka as x,l as F,la as n,ma as e,na as m,oa as w,ob as R,pa as h,qa as g,t as f,u as b,ya as t,za as p}from"./chunk-MBLZB6XS.js";import"./chunk-EH2LGOXC.js";import"./chunk-YDOPGCYI.js";import"./chunk-LV7Y7JYD.js";var I=(o,a)=>a.id,Q=()=>["Architecture","Design Patterns"];function H(o,a){if(o&1){let i=w();n(0,"button",12),h("click",function(){let s=f(i).$implicit,d=g();return b(d.activeCategory=s)}),n(1,"span",13),t(2),e(),n(3,"span",14),t(4),e(),n(5,"span",15),t(6),e()()}if(o&2){let i=a.$implicit,l=g();P("active",l.activeCategory===i),r(2),p(l.categoryIcon(i)),r(2),p(i),r(2),p(l.categoryCount(i))}}function G(o,a){o&1&&(n(0,"p",4),t(1,"Creational patterns deal with "),n(2,"strong"),t(3,"object creation"),e(),t(4," \u2014 abstracting the instantiation process to make a system independent of how objects are created and composed."),e())}function J(o,a){o&1&&(n(0,"p",4),t(1,"Structural patterns deal with "),n(2,"strong"),t(3,"object composition"),e(),t(4," \u2014 creating relationships between objects to form larger, more flexible structures."),e())}function X(o,a){o&1&&(n(0,"p",4),t(1,"Behavioral patterns deal with "),n(2,"strong"),t(3,"object communication"),e(),t(4," \u2014 defining how objects interact and distribute responsibility."),e())}function Y(o,a){o&1&&(n(0,"span",22),t(1,"\u26A1 Interactive"),e())}function Z(o,a){o&1&&(n(0,"div",25)(1,"div",39)(2,"div",40),t(3,"DatabasePool"),e(),m(4,"div",41),n(5,"div",42),t(6,"- instance: DatabasePool"),e(),m(7,"div",41),n(8,"div",43),t(9,"+ getInstance(): DatabasePool"),e(),n(10,"div",44),t(11,"+ query(sql): Result"),e()(),n(12,"div",45),t(13,"\u27F2 returns same instance"),e()())}function ee(o,a){o&1&&(n(0,"div",25)(1,"div",46)(2,"div",47)(3,"div",48),t(4,"\xABinterface\xBB"),e(),n(5,"div",40),t(6,"Notifier"),e(),m(7,"div",41),n(8,"div",44),t(9,"+ send(msg): void"),e()()(),n(10,"div",49),t(11,"\u25B2"),e(),m(12,"div",50),n(13,"div",51)(14,"div",52),t(15,"EmailNotifier"),e(),n(16,"div",52),t(17,"SmsNotifier"),e(),n(18,"div",52),t(19,"PushNotifier"),e()(),n(20,"div",53),t(21,"createNotifier(type) \u2192 concrete"),e()())}function te(o,a){o&1&&(n(0,"div",25)(1,"div",46)(2,"div",39)(3,"div",40),t(4,"QueryBuilder"),e(),m(5,"div",41),n(6,"div",44),t(7,".from(table): this"),e(),n(8,"div",44),t(9,".where(cond): this"),e(),n(10,"div",44),t(11,".limit(n): this"),e(),n(12,"div",54),t(13,".build(): string"),e()()(),n(14,"div",55),t(15,"Method chaining \u2014 returns "),n(16,"code"),t(17,"this"),e()()())}function ne(o,a){o&1&&(n(0,"div",25)(1,"div",51)(2,"div",39)(3,"div",40),t(4,"defaults"),e(),m(5,"div",41),n(6,"div",42),t(7,'theme: "dark"'),e(),n(8,"div",54),t(9,"clone(): this"),e()(),n(10,"div",56),t(11,"clone() \u2192"),e(),n(12,"div",39)(13,"div",40),t(14,"alice"),e(),m(15,"div",41),n(16,"div",42),t(17,'theme: "light"'),e(),n(18,"div",57),t(19,"deep copy"),e()()()())}function ie(o,a){o&1&&(n(0,"div",25)(1,"div",58)(2,"div",59),t(3,"Client"),e(),n(4,"div",60),t(5,"\u2192"),e(),n(6,"div",61)(7,"div",48),t(8,"\xABinterface\xBB"),e(),n(9,"div",40),t(10,"PaymentProcessor"),e()()(),n(11,"div",62)(12,"div",49),t(13,"\u25B2"),e(),m(14,"div",63),e(),n(15,"div",58),m(16,"div")(17,"div"),n(18,"div",39)(19,"div",40),t(20,"LegacyPaymentAdapter"),e(),m(21,"div",41),n(22,"div",42),t(23,"wraps: LegacyGateway"),e(),n(24,"div",44),t(25,"charge(cents, token)"),e()()()())}function oe(o,a){o&1&&(n(0,"div",25)(1,"div",64)(2,"div",65),t(3,"PrefixLogger"),e(),n(4,"div",66),t(5,"TimestampLogger"),e(),n(6,"div",67),t(7,"ConsoleLogger"),e()(),n(8,"div",53),t(9,"Each wraps and extends the previous"),e()())}function re(o,a){o&1&&(n(0,"div",25)(1,"div",46)(2,"div",59),t(3,"Client"),e(),n(4,"div",60),t(5,"\u2192"),e(),n(6,"div",39)(7,"div",40),t(8,"OrderFacade"),e(),m(9,"div",41),n(10,"div",44),t(11,"placeOrder()"),e()()(),n(12,"div",68)(13,"div",69),t(14,"InventoryService"),e(),n(15,"div",69),t(16,"PaymentService"),e(),n(17,"div",69),t(18,"EmailService"),e()(),n(19,"div",53),t(20,"Client calls one method; facade coordinates three"),e()())}function ae(o,a){o&1&&(n(0,"div",25)(1,"div",51)(2,"div",39)(3,"div",40),t(4,"LazyImage"),e(),m(5,"div",41),n(6,"div",42),t(7,"real: RealImage | null"),e(),n(8,"div",44),t(9,"display() \u2192 loads lazily"),e()(),n(10,"div",70),t(11,"wraps lazily \u2192"),e(),n(12,"div",39)(13,"div",40),t(14,"RealImage"),e(),m(15,"div",41),n(16,"div",44),t(17,"display()"),e()()()())}function le(o,a){o&1&&(n(0,"div",25)(1,"div",71)(2,"div",40),t(3,"EventBus (Publisher)"),e(),m(4,"div",41),n(5,"div",44),t(6,"subscribe(event, obs)"),e(),n(7,"div",44),t(8,"unsubscribe(event, obs)"),e(),n(9,"div",54),t(10,"publish(event, data)"),e()(),n(11,"div",72),m(12,"div",73),n(13,"div",74),t(14,"notifies"),e(),m(15,"div",73),e(),n(16,"div",51)(17,"div",75),t(18,"EmailService"),e(),n(19,"div",75),t(20,"Analytics"),e(),n(21,"div",75),t(22,"AuditLogger"),e()()())}function se(o,a){o&1&&(n(0,"div",25)(1,"div",51)(2,"div",39)(3,"div",40),t(4,"Sorter (Context)"),e(),m(5,"div",41),n(6,"div",42),t(7,"strategy: SortStrategy"),e(),n(8,"div",44),t(9,"setStrategy(s)"),e(),n(10,"div",44),t(11,"sort(arr)"),e()(),n(12,"div",60),t(13,"\u2192"),e(),n(14,"div",47)(15,"div",48),t(16,"\xABinterface\xBB"),e(),n(17,"div",40),t(18,"SortStrategy"),e(),m(19,"div",41),n(20,"div",44),t(21,"sort(arr): number[]"),e()()(),n(22,"div",76),t(23,"\u25B2"),e(),m(24,"div",77),n(25,"div",51)(26,"div",52),t(27,"BubbleSort"),e(),n(28,"div",52),t(29,"QuickSort"),e(),n(30,"div",52),t(31,"InsertionSort"),e()()())}function ce(o,a){o&1&&(n(0,"div",25)(1,"div",78)(2,"div",59),t(3,"Invoker"),m(4,"br"),n(5,"small"),t(6,"history.execute(cmd)"),e()(),n(7,"div",60),t(8,"\u2192"),e(),n(9,"div",47)(10,"div",48),t(11,"\xABinterface\xBB"),e(),n(12,"div",40),t(13,"Command"),e(),m(14,"div",41),n(15,"div",44),t(16,"execute()"),e(),n(17,"div",44),t(18,"undo()"),e()(),n(19,"div",60),t(20,"\u2192"),e(),n(21,"div",52),t(22,"TextEditor"),m(23,"br"),n(24,"small"),t(25,"(Receiver)"),e()()()())}function de(o,a){o&1&&(n(0,"div",25)(1,"div",79)(2,"div",80),t(3,"Pending"),e(),n(4,"div",81),t(5,"pay() \u2192"),e(),n(6,"div",82),t(7,"Paid"),e(),n(8,"div",81),t(9,"ship() \u2192"),e(),n(10,"div",83),t(11,"Shipped"),e(),n(12,"div",81),t(13,"deliver() \u2192"),e(),n(14,"div",84),t(15,"Delivered"),e()()())}function me(o,a){if(o&1&&(n(0,"div",94)(1,"span",95),t(2,"\u203A"),e(),t(3),e()),o&2){let i=a.$implicit;P("log-highlight",!0),r(3),S(" ",i," ")}}function ge(o,a){o&1&&(n(0,"span",92),t(1,"Click the button to get instances\u2026"),e())}function pe(o,a){if(o&1&&(n(0,"div",93),t(1),e()),o&2){let i=g(3);r(),S(" \u2705 All ",i.singletonCallCount," calls returned the same instance ID \u2014 the constructor ran once. ")}}function ue(o,a){if(o&1){let i=w();n(0,"div",26)(1,"div",85),t(2,"\u26A1 Live demo \u2014 try calling getInstance() multiple times"),e(),n(3,"div",86)(4,"button",87),h("click",function(){f(i);let s=g(2);return b(s.callGetInstance())}),t(5,"getInstance()"),e(),n(6,"button",88),h("click",function(){f(i);let s=g(2);return b(s.resetSingleton())}),t(7,"Reset"),e(),n(8,"span",89),t(9),e()(),n(10,"div",90),_(11,me,4,3,"div",91,y),v(13,ge,2,0,"span",92),e(),v(14,pe,2,1,"div",93),e()}if(o&2){let i=g(2);r(9),S("Called ",i.singletonCallCount,"\xD7"),r(2),x(i.singletonLog),r(2),c(13,i.singletonLog.length===0?13:-1),r(),c(14,i.singletonCallCount>=3?14:-1)}}function fe(o,a){if(o&1&&(n(0,"span",104),t(1),e()),o&2){let i=g().$implicit;r(),S('\u2190 received "',i.lastEvent,'"')}}function be(o,a){if(o&1&&(n(0,"span",105),t(1),e()),o&2){let i=g().$implicit;r(),p(i.active?"subscribed":"unsubscribed")}}function _e(o,a){if(o&1){let i=w();n(0,"div",100)(1,"button",101),h("click",function(){let s=f(i).$implicit,d=g(3);return b(d.toggleObsSubscriber(s))}),t(2),e(),n(3,"div",102)(4,"span",103),t(5),e(),v(6,fe,2,1,"span",104)(7,be,2,1),e()()}if(o&2){let i=a.$implicit;P("obs-active",i.active)("obs-notified",i.lastEvent),r(2),S(" ",i.active?"\u2713":"\u2717"," "),r(3),p(i.name),r(),c(6,i.lastEvent?6:7)}}function xe(o,a){if(o&1&&(n(0,"option",99),t(1),e()),o&2){let i=a.$implicit;O("value",i),r(),p(i)}}function ve(o,a){if(o&1&&(n(0,"div",94)(1,"span",95),t(2,"\u203A"),e(),t(3),e()),o&2){let i=a.$implicit;r(3),S(" ",i,"")}}function he(o,a){o&1&&(n(0,"span",92),t(1,"Click publish to emit events\u2026"),e())}function Ce(o,a){if(o&1){let i=w();n(0,"div",26)(1,"div",85),t(2,"\u26A1 Live demo \u2014 subscribe/unsubscribe, then publish"),e(),n(3,"div",96),_(4,_e,8,7,"div",97,I),e(),n(6,"div",86)(7,"select",98),D("ngModelChange",function(s){f(i);let d=g(2);return T(d.selectedObsEvent,s)||(d.selectedObsEvent=s),b(s)}),_(8,xe,2,2,"option",99,M),e(),n(10,"button",87),h("click",function(){f(i);let s=g(2);return b(s.publishObsEvent())}),t(11,"publish()"),e()(),n(12,"div",90),_(13,ve,4,1,"div",94,y),v(15,he,2,0,"span",92),e()()}if(o&2){let i=g(2);r(4),x(i.obsSubscribers),r(3),k("ngModel",i.selectedObsEvent),r(),x(i.obsEvents),r(5),x(i.obsLog),r(2),c(15,i.obsLog.length===0?15:-1)}}function ye(o,a){if(o&1&&(n(0,"div",115)(1,"span",116),t(2),e()()),o&2){let i=a.$implicit;j("height",i*16,"px")("background","hsl("+i*36+",70%,55%)"),r(2),p(i)}}function Se(o,a){if(o&1&&(n(0,"div",94)(1,"span",95),t(2,"\u203A"),e(),t(3),e()),o&2){let i=a.$implicit;r(3),S(" ",i,"")}}function Pe(o,a){if(o&1&&(n(0,"div",112)(1,"div",113),_(2,ye,3,5,"div",114,y),e(),n(4,"div",90),_(5,Se,4,1,"div",94,y),e()()),o&2){let i=g(3);r(2),x(i.strategyResult),r(3),x(i.strategySteps)}}function we(o,a){if(o&1){let i=w();n(0,"div",26)(1,"div",85),t(2,"\u26A1 Live demo \u2014 swap the algorithm at runtime"),e(),n(3,"div",106)(4,"div",107)(5,"label",108),t(6,"Numbers"),e(),n(7,"input",109),D("ngModelChange",function(s){f(i);let d=g(2);return T(d.strategyInput,s)||(d.strategyInput=s),b(s)}),e()(),n(8,"div",107)(9,"label",108),t(10,"Strategy"),e(),n(11,"div",110)(12,"button",111),h("click",function(){f(i);let s=g(2);return b(s.strategySelected="bubble")}),t(13,"Bubble Sort"),e(),n(14,"button",111),h("click",function(){f(i);let s=g(2);return b(s.strategySelected="insertion")}),t(15,"Insertion Sort"),e(),n(16,"button",111),h("click",function(){f(i);let s=g(2);return b(s.strategySelected="quick")}),t(17,"Quick Sort"),e()()()(),n(18,"div",86)(19,"button",87),h("click",function(){f(i);let s=g(2);return b(s.runStrategy())}),t(20,"Run sort"),e(),n(21,"button",88),h("click",function(){f(i);let s=g(2);return b(s.resetStrategy())}),t(22,"Reset"),e()(),v(23,Pe,7,0,"div",112),e()}if(o&2){let i=g(2);r(7),k("ngModel",i.strategyInput),r(5),P("active",i.strategySelected==="bubble"),r(2),P("active",i.strategySelected==="insertion"),r(2),P("active",i.strategySelected==="quick"),r(7),c(23,i.strategyRan?23:-1)}}function Oe(o,a){if(o&1&&(n(0,"li"),t(1),e()),o&2){let i=a.$implicit;r(),p(i)}}function Ee(o,a){if(o&1&&(n(0,"li"),t(1),e()),o&2){let i=a.$implicit;r(),p(i)}}function Me(o,a){if(o&1&&(n(0,"span",34),t(1),e()),o&2){let i=a.$implicit;r(),p(i)}}function ke(o,a){if(o&1&&(n(0,"div",16)(1,"div",17)(2,"span",18),t(3),e(),n(4,"div",19)(5,"h2",20),t(6),e(),n(7,"span",21),t(8),e()(),v(9,Y,2,0,"span",22),e(),n(10,"p",23),t(11),e(),n(12,"div",24),v(13,Z,14,0,"div",25)(14,ee,22,0,"div",25)(15,te,18,0,"div",25)(16,ne,20,0,"div",25)(17,ie,26,0,"div",25)(18,oe,10,0,"div",25)(19,re,21,0,"div",25)(20,ae,18,0,"div",25)(21,le,23,0,"div",25)(22,se,32,0,"div",25)(23,ce,26,0,"div",25)(24,de,16,0,"div",25),e(),v(25,ue,15,3,"div",26)(26,Ce,16,2,"div",26)(27,we,24,8,"div",26),n(28,"div",27)(29,"span",28),t(30,"Key participants"),e(),n(31,"ul",29),_(32,Oe,2,1,"li",null,y),e()(),n(34,"div",30)(35,"span",28),t(36,"When to use"),e(),n(37,"ul",31),_(38,Ee,2,1,"li",null,y),e()(),n(40,"div",32)(41,"span",28),t(42,"Real-world usage"),e(),n(43,"div",33),_(44,Me,2,1,"span",34,y),e()(),n(46,"details",35)(47,"summary",36),t(48,"TypeScript implementation"),e(),n(49,"pre",37),m(50,"code",38),e()()()),o&2){let i=a.$implicit,l=g();E("card-"+i.category.toLowerCase()),r(3),p(i.icon),r(3),p(i.name),r(),E("badge-"+i.category.toLowerCase()),r(),p(i.category),r(),c(9,i.interactive?9:-1),r(2),p(i.intent),r(2),c(13,i.id==="singleton"?13:-1),r(),c(14,i.id==="factory"?14:-1),r(),c(15,i.id==="builder"?15:-1),r(),c(16,i.id==="prototype"?16:-1),r(),c(17,i.id==="adapter"?17:-1),r(),c(18,i.id==="decorator"?18:-1),r(),c(19,i.id==="facade"?19:-1),r(),c(20,i.id==="proxy"?20:-1),r(),c(21,i.id==="observer"?21:-1),r(),c(22,i.id==="strategy"?22:-1),r(),c(23,i.id==="command"?23:-1),r(),c(24,i.id==="state"?24:-1),r(),c(25,i.id==="singleton"?25:-1),r(),c(26,i.id==="observer"?26:-1),r(),c(27,i.id==="strategy"?27:-1),r(5),x(i.participants),r(6),x(i.whenToUse),r(6),x(i.realWorld),r(6),O("textContent",l.codes[i.codeKey])}}function Te(o,a){o&1&&t(0," Global state can hide dependencies; hard to test. ")}function De(o,a){o&1&&t(0," Adds creator abstraction layer; may be overkill for simple cases. ")}function Ie(o,a){o&1&&t(0," More verbose; justifies itself only for complex objects. ")}function Fe(o,a){o&1&&t(0," Shallow vs deep copy must be handled carefully. ")}function je(o,a){o&1&&t(0," Adds indirection; keep adapters thin. ")}function Le(o,a){o&1&&t(0," Deep chains are hard to debug; keep layers focused. ")}function ze(o,a){o&1&&t(0,' Can become a "god object" if it grows too large. ')}function Ae(o,a){o&1&&t(0," Hidden behaviour can surprise; document clearly. ")}function Re(o,a){o&1&&t(0," Memory leaks if subscriptions are not cleaned up. ")}function Be(o,a){o&1&&t(0," Client must know which strategies exist to choose. ")}function Ne(o,a){o&1&&t(0," Undo stack can consume memory for long sessions. ")}function $e(o,a){o&1&&t(0," Many small state classes; use a library (XState) at scale. ")}function Ve(o,a){if(o&1&&(n(0,"div",11)(1,"span",117),t(2),e(),n(3,"span",118),t(4),e(),n(5,"span",119),t(6),e(),n(7,"span",120),v(8,Te,1,0)(9,De,1,0)(10,Ie,1,0)(11,Fe,1,0)(12,je,1,0)(13,Le,1,0)(14,ze,1,0)(15,Ae,1,0)(16,Re,1,0)(17,Be,1,0)(18,Ne,1,0)(19,$e,1,0),e()()),o&2){let i=a.$implicit;r(2),L("",i.icon," ",i.name,""),r(),E("badge-"+i.category.toLowerCase()),r(),p(i.category),r(2),p(i.intent.split(".")[0]),r(2),c(8,i.id==="singleton"?8:-1),r(),c(9,i.id==="factory"?9:-1),r(),c(10,i.id==="builder"?10:-1),r(),c(11,i.id==="prototype"?11:-1),r(),c(12,i.id==="adapter"?12:-1),r(),c(13,i.id==="decorator"?13:-1),r(),c(14,i.id==="facade"?14:-1),r(),c(15,i.id==="proxy"?15:-1),r(),c(16,i.id==="observer"?16:-1),r(),c(17,i.id==="strategy"?17:-1),r(),c(18,i.id==="command"?18:-1),r(),c(19,i.id==="state"?19:-1)}}var He=(()=>{class o{constructor(){this.activeCategory="Creational",this.categories=["Creational","Structural","Behavioral"],this.patterns=[{id:"singleton",name:"Singleton",category:"Creational",icon:"1\uFE0F\u20E3",intent:"Ensures a class has only one instance and provides a global access point to it.",participants:["Singleton \u2014 holds a private static instance and exposes a static getInstance() method."],whenToUse:["One shared resource \u2014 database pool, logger, config, feature flags.","Global state that must be consistent across the application.","Expensive initialisation that should only happen once."],realWorld:["Node.js module cache (require() returns the same export)","Database connection pool","Angular services provided at root (singleton by default)"],codeKey:"singleton",interactive:!0},{id:"factory",name:"Factory Method",category:"Creational",icon:"\u{1F3ED}",intent:"Defines an interface for creating objects but lets subclasses decide which class to instantiate.",participants:["Creator \u2014 declares the factory method.","ConcreteCreator \u2014 overrides the factory method.","Product \u2014 the interface of created objects.","ConcreteProduct \u2014 the actual object created."],whenToUse:["You don't know ahead of time what class to instantiate.","You want subclasses to control what gets created.","Creating objects that should be easily swapped via configuration."],realWorld:["Angular ComponentFactory","React.createElement()","ORM model factories (Sequelize, Prisma)","Notification factory (Email | SMS | Push)"],codeKey:"factory"},{id:"builder",name:"Builder",category:"Creational",icon:"\u{1F528}",intent:"Separates the construction of a complex object from its representation, allowing the same construction process to create different representations.",participants:["Director \u2014 orchestrates building steps.","Builder \u2014 interface declaring build steps.","ConcreteBuilder \u2014 implements build steps.","Product \u2014 the complex object being built."],whenToUse:["Constructing complex objects with many optional parameters.",'Avoiding "telescoping constructor" anti-pattern.',"Building the same object in different configurations."],realWorld:["Prisma / Sequelize query builders","Fetch RequestInit builder","Email template builders (title, body, attachments)","SQL query builder (knex.js)"],codeKey:"builder"},{id:"prototype",name:"Prototype",category:"Creational",icon:"\u{1F9EC}",intent:"Creates new objects by copying (cloning) an existing object, avoiding the cost of creating from scratch.",participants:["Prototype \u2014 interface declaring a clone() method.","ConcretePrototype \u2014 implements clone().","Client \u2014 calls clone() to create new objects."],whenToUse:["Object creation is expensive but copying is cheap.","Classes to instantiate are specified at runtime.","Avoiding a class hierarchy of factories."],realWorld:["Object.assign() / spread operator for Redux state","structuredClone() for deep copies","Template objects cloned for each form instance","Jest mock factories"],codeKey:"prototype"},{id:"adapter",name:"Adapter",category:"Structural",icon:"\u{1F50C}",intent:"Converts an incompatible interface into one the client expects. Allows classes that couldn't work together to collaborate.",participants:["Target \u2014 interface the client expects.","Adaptee \u2014 existing class with incompatible interface.","Adapter \u2014 wraps Adaptee, implements Target.","Client \u2014 uses Target interface."],whenToUse:["Integrating a third-party library with a different API.","Migrating legacy code without changing its internals.","Making multiple APIs conform to one interface."],realWorld:["Angular HttpClient interceptors wrapping fetch","Payment gateway adapters (Stripe / PayPal \u2192 same interface)","Converting XML API responses to JSON format","ORM adapters (MySQL / PostgreSQL / SQLite)"],codeKey:"adapter"},{id:"decorator",name:"Decorator",category:"Structural",icon:"\u{1F380}",intent:"Attaches additional responsibilities to an object dynamically. A flexible alternative to subclassing for extending functionality.",participants:["Component \u2014 interface for objects that can be decorated.","ConcreteComponent \u2014 the object to be decorated.","Decorator \u2014 wraps a Component, adding behaviour.","ConcreteDecorator \u2014 adds specific behaviour."],whenToUse:["Adding behaviour to individual objects without affecting others.","When subclassing would lead to an explosion of classes.","Layering behaviours like logging, caching, auth."],realWorld:["Express middleware chain (logging \u2192 auth \u2192 rate-limit \u2192 handler)","TypeScript / Angular @Component, @Injectable decorators","React HOCs (withAuth, withLogging)","Python functools.wraps"],codeKey:"decorator"},{id:"facade",name:"Facade",category:"Structural",icon:"\u{1F3DB}\uFE0F",intent:"Provides a simplified interface to a complex subsystem, hiding its complexity from clients.",participants:["Facade \u2014 simple interface the client calls.","Subsystem classes \u2014 complex components the facade coordinates."],whenToUse:["Simplifying a complex library or framework for common use cases.","Layering a system so only the facade is exposed.","Reducing tight coupling between clients and a subsystem."],realWorld:["Angular HttpClient (facade over XMLHttpRequest/fetch + interceptors)","AWS SDK (facade over complex REST APIs)","OrderService coordinating Inventory + Payment + Email","Redux store (facade over state management machinery)"],codeKey:"facade"},{id:"proxy",name:"Proxy",category:"Structural",icon:"\u{1FA9E}",intent:"Provides a surrogate or placeholder for another object to control access, add lazy loading, caching, or logging.",participants:["Subject \u2014 common interface for RealSubject and Proxy.","RealSubject \u2014 the real object doing the work.","Proxy \u2014 controls access to RealSubject."],whenToUse:["Lazy loading expensive objects (virtual proxy).","Access control and authentication (protection proxy).","Caching results of expensive operations (caching proxy).","Logging, auditing, or monitoring (logging proxy)."],realWorld:["ES6 Proxy object (intercept property access)","Angular lazy-loaded routes (virtual proxy)","Service worker caching API responses","CDN as proxy caching origin server responses"],codeKey:"proxy"},{id:"observer",name:"Observer",category:"Behavioral",icon:"\u{1F4E1}",intent:"Defines a one-to-many dependency so that when one object changes state, all its dependents are notified and updated automatically.",participants:["Subject (Publisher) \u2014 maintains a list of observers, notifies them on change.","Observer (Subscriber) \u2014 interface with an update() method.","ConcreteObserver \u2014 reacts to Subject's notifications."],whenToUse:["Changes to one object require updating others, and you don't know how many.","Event-driven systems where decoupling is essential.","Implementing distributed event-handling systems."],realWorld:["RxJS Observables / Subject","Angular EventEmitter and @Output()","DOM addEventListener","Redux / NgRx store subscriptions"],codeKey:"observer",interactive:!0},{id:"strategy",name:"Strategy",category:"Behavioral",icon:"\u265F\uFE0F",intent:"Defines a family of algorithms, encapsulates each one, and makes them interchangeable. Lets the algorithm vary independently from clients that use it.",participants:["Context \u2014 uses a Strategy, can switch at runtime.","Strategy \u2014 interface common to all algorithms.","ConcreteStrategy A/B/C \u2014 each algorithm variant."],whenToUse:["Swapping algorithms or behaviours at runtime.","Avoiding conditionals selecting different algorithm variants.","Isolating algorithm logic from the class that uses it."],realWorld:["Sorting strategies (bubble, quick, merge)","Payment strategies (card, PayPal, crypto)","Compression strategies (gzip, brotli, zstd)","Auth strategies (Passport.js \u2014 local, JWT, OAuth)"],codeKey:"strategy",interactive:!0},{id:"command",name:"Command",category:"Behavioral",icon:"\u{1F4CB}",intent:"Encapsulates a request as an object, allowing parameterisation, queuing, logging, and undo/redo operations.",participants:["Invoker \u2014 triggers commands without knowing the receiver.","Command \u2014 interface with execute() / undo().","ConcreteCommand \u2014 binds a Receiver with an action.","Receiver \u2014 the object that actually performs the work."],whenToUse:["Implementing undo/redo functionality.","Queuing or scheduling operations.","Decoupling the sender of a request from its receiver."],realWorld:["Redux / NgRx actions (dispatch \u2192 reducer)","Angular Router navigation commands","Text editor undo stack","Job queues (BullMQ, SQS messages)"],codeKey:"command"},{id:"state",name:"State",category:"Behavioral",icon:"\u{1F6A6}",intent:"Allows an object to alter its behaviour when its internal state changes. The object will appear to change its class.",participants:["Context \u2014 maintains a reference to current State, delegates behaviour.","State \u2014 interface declaring state-specific behaviour.","ConcreteState A/B/C \u2014 implements behaviour for each state."],whenToUse:["An object's behaviour depends on its state and must change at runtime.","Eliminating large conditionals based on state.","Implementing finite state machines."],realWorld:["Order state machine (pending \u2192 paid \u2192 shipped \u2192 delivered)","Traffic light controller","Media player (stopped / playing / paused)","NgRx/XState state machines"],codeKey:"state"}],this.codes={singleton:`class DatabasePool {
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
console.log(a === b);  // true`,factory:`interface Notifier { send(msg: string): void; }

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
n.send('Welcome!');  // Email: Welcome!`,builder:`class QueryBuilder {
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
// SELECT * FROM orders WHERE status = "paid" AND total > 100 LIMIT 25`,prototype:`interface Cloneable<T> { clone(): T; }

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
console.log(alice.theme);       // 'light'`,adapter:`// Legacy payment API \u2014 incompatible interface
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
await processor.charge(4999, 'tok_visa');`,decorator:`interface Logger { log(msg: string): void; }

class ConsoleLogger implements Logger {
  log(msg: string) { console.log(msg); }
}

// Decorator \u2014 wraps another Logger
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

// Stack decorators \u2014 each wraps the previous
const logger = new PrefixLogger(
  new TimestampLogger(new ConsoleLogger()),
  '[APP]'
);
logger.log('Server started');
// [APP] [2025-01-15T10:00:00.000Z] Server started`,facade:`// Complex subsystem classes
class InventoryService {
  reserve(productId: string, qty: number) { /* ... */ }
}
class PaymentService {
  charge(userId: string, amount: number) { /* ... */ }
}
class EmailService {
  sendConfirmation(userId: string, orderId: string) { /* ... */ }
}

// Facade \u2014 one simple method replaces three calls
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
await orders.placeOrder('user-1', 'prod-42', 2);`,proxy:`interface ImageLoader { display(): string; }

class RealImage implements ImageLoader {
  constructor(private url: string) {
    console.log(\`Downloading \${url}\u2026\`);   // expensive
  }
  display() { return \`<img src="\${this.url}">\`; }
}

// Virtual proxy \u2014 delays creation until actually needed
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
// Downloading\u2026 then returns <img> tag`,observer:`interface Observer { update(event: string, data: unknown): void; }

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
// [order:paid] { orderId: 'ORD-42', amount: 99 }`,strategy:`interface SortStrategy { sort(arr: number[]): number[]; }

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
console.log(sorter.sort([5, 2, 8, 1]));    // [1, 2, 5, 8]`,command:`interface Command { execute(): void; undo(): void; }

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
console.log(editor.getContent());  // "Hello"`,state:`interface OrderState {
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
}`},this._singletonId=Math.random().toString(36).slice(2,8).toUpperCase(),this.singletonCallCount=0,this.singletonLog=[],this.obsSubscribers=[{id:1,name:"EmailService",active:!0,lastEvent:""},{id:2,name:"AnalyticsService",active:!0,lastEvent:""},{id:3,name:"AuditLogger",active:!1,lastEvent:""}],this.obsEvents=["user:login","order:paid","item:added"],this.selectedObsEvent="user:login",this.obsLog=[],this.strategyInput="8 3 5 1 9 2 7 4 6",this.strategySelected="bubble",this.strategyResult=[],this.strategySteps=[],this.strategyRan=!1}callGetInstance(){this.singletonCallCount++,this.singletonLog=[...this.singletonLog.slice(-4),`Call #${this.singletonCallCount} \u2192 instance id: ${this._singletonId}`]}resetSingleton(){this.singletonCallCount=0,this.singletonLog=[]}toggleObsSubscriber(i){i.active=!i.active}publishObsEvent(){let i=this.selectedObsEvent,l=this.obsSubscribers.filter(d=>d.active);l.forEach(d=>{d.lastEvent=i,setTimeout(()=>{d.lastEvent=""},1800)});let s=l.map(d=>d.name).join(", ")||"nobody";this.obsLog=[...this.obsLog.slice(-4),`publish("${i}") \u2192 notified: ${s}`]}runStrategy(){let i=this.strategyInput.split(/\s+/).map(Number).filter(l=>!isNaN(l));if(this.strategySteps=[],this.strategyRan=!0,this.strategySelected==="bubble"){let l=[...i],s=0;for(let d=0;d<l.length;d++)for(let u=0;u<l.length-d-1;u++)l[u]>l[u+1]&&([l[u],l[u+1]]=[l[u+1],l[u]],s++);this.strategyResult=l,this.strategySteps=[`Bubble Sort: ${s} swaps across ${l.length} passes`,`Result: [${l.join(", ")}]`]}else if(this.strategySelected==="insertion"){let l=[...i],s=0;for(let d=1;d<l.length;d++){let u=l[d],C=d-1;for(;C>=0&&l[C]>u;)l[C+1]=l[C],C--,s++;l[C+1]=u}this.strategyResult=l,this.strategySteps=[`Insertion Sort: ${s} shifts`,`Result: [${l.join(", ")}]`]}else{let l=s=>{if(s.length<=1)return s;let[d,...u]=s;return[...l(u.filter(C=>C<=d)),d,...l(u.filter(C=>C>d))]};this.strategyResult=l(i),this.strategySteps=["Quick Sort: divide & conquer, O(n log n) average",`Result: [${this.strategyResult.join(", ")}]`]}}resetStrategy(){this.strategyResult=[],this.strategySteps=[],this.strategyRan=!1,this.strategyInput="8 3 5 1 9 2 7 4 6"}get visiblePatterns(){return this.patterns.filter(i=>i.category===this.activeCategory)}categoryCount(i){return this.patterns.filter(l=>l.category===i).length}categoryColor(i){return{Creational:"#7c3aed",Structural:"#2563eb",Behavioral:"#d97706"}[i]}categoryIcon(i){return{Creational:"\u{1F3D7}\uFE0F",Structural:"\u{1F529}",Behavioral:"\u{1F504}"}[i]}static{this.\u0275fac=function(l){return new(l||o)}}static{this.\u0275cmp=F({type:o,selectors:[["app-design-patterns"]],standalone:!0,features:[z],decls:31,vars:5,consts:[[1,"dp-page"],["title","\u{1F9E9} Design Patterns",3,"breadcrumbs"],[1,"cat-tabs"],[1,"cat-tab",3,"active"],[1,"cat-desc"],[1,"patterns-grid"],[1,"pattern-card",3,"class"],[1,"ref-card"],[1,"ref-title"],[1,"ref-table"],[1,"ref-header"],[1,"ref-row"],[1,"cat-tab",3,"click"],[1,"cat-icon"],[1,"cat-name"],[1,"cat-count"],[1,"pattern-card"],[1,"card-header"],[1,"p-icon"],[1,"p-title-group"],[1,"p-name"],[1,"p-badge"],[1,"interactive-tag"],[1,"p-intent"],[1,"diagram-area"],[1,"diagram"],[1,"demo-box"],[1,"participants"],[1,"section-label"],[1,"participant-list"],[1,"when-to-use"],[1,"wtu-list"],[1,"real-world"],[1,"rw-tags"],[1,"rw-tag"],[1,"code-details"],[1,"code-summary"],[1,"code-block"],[3,"textContent"],[1,"uml-box","uml-concrete"],[1,"uml-title"],[1,"uml-divider"],[1,"uml-field"],[1,"uml-method","uml-static"],[1,"uml-method"],[1,"self-arrow"],[1,"uml-row"],[1,"uml-box","uml-interface"],[1,"uml-stereotype"],[1,"uml-arrow-down"],[1,"uml-arrow-line"],[1,"uml-row","gap"],[1,"uml-box","uml-concrete","uml-small"],[1,"diagram-note"],[1,"uml-method","uml-highlight"],[1,"chain-label"],[1,"clone-arrow"],[1,"uml-note"],[1,"uml-row","gap-wide"],[1,"uml-box","uml-client","uml-small"],[1,"uml-arrow-h"],[1,"uml-box","uml-interface","uml-small"],[2,"align-self","flex-end","margin-right","48px"],[1,"uml-arrow-line","short"],[1,"dec-chain"],[1,"dec-layer","dec-outer"],[1,"dec-layer","dec-mid"],[1,"dec-layer","dec-inner"],[1,"facade-arrows"],[1,"uml-box","uml-subsystem"],[1,"proxy-arrow"],[1,"uml-box","uml-concrete","obs-pub"],[1,"obs-arrows"],[1,"obs-arrow-line"],[1,"obs-notify"],[1,"uml-box","uml-concrete","uml-small","obs-sub"],[1,"uml-arrow-down",2,"align-self","flex-end","margin-right","0"],[1,"uml-arrow-line",2,"align-self","flex-end","margin-right","0"],[1,"cmd-flow"],[1,"state-flow"],[1,"state-bubble","state-pending"],[1,"state-arrow"],[1,"state-bubble","state-paid"],[1,"state-bubble","state-shipped"],[1,"state-bubble","state-done"],[1,"demo-title"],[1,"demo-controls"],[1,"demo-btn",3,"click"],[1,"demo-reset",3,"click"],[1,"demo-stat"],[1,"demo-log"],[1,"log-line",3,"log-highlight"],[1,"log-empty"],[1,"demo-insight"],[1,"log-line"],[1,"log-arrow"],[1,"obs-subscribers"],[1,"obs-sub-card",3,"obs-active","obs-notified"],[1,"demo-select",3,"ngModelChange","ngModel"],[3,"value"],[1,"obs-sub-card"],[1,"obs-toggle",3,"click"],[1,"obs-sub-info"],[1,"obs-sub-name"],[1,"obs-received"],[1,"obs-status"],[1,"strategy-controls"],[1,"strategy-row"],[1,"demo-label"],["type","text","placeholder","e.g. 5 2 8 1 9",1,"demo-input",3,"ngModelChange","ngModel"],[1,"strategy-pills"],[1,"strategy-pill",3,"click"],[1,"strategy-result"],[1,"sorted-bars"],[1,"sort-bar",3,"height","background"],[1,"sort-bar"],[1,"bar-label"],[1,"ref-name"],[1,"ref-cat"],[1,"ref-problem"],[1,"ref-tradeoff"]],template:function(l,s){l&1&&(n(0,"div",0)(1,"app-page-header",1)(2,"p"),t(3,"The 12 most practical software design patterns, each with a visual class diagram, TypeScript implementation, and real-world usage. Three patterns include a "),n(4,"strong"),t(5,"live interactive demo"),e(),t(6,"."),e()(),n(7,"div",2),_(8,H,7,5,"button",3,M),e(),v(10,G,5,0,"p",4)(11,J,5,0,"p",4)(12,X,5,0,"p",4),n(13,"div",5),_(14,ke,51,25,"div",6,I),e(),n(16,"section",7)(17,"h2",8),t(18,"Quick reference \u2014 all 12 patterns"),e(),n(19,"div",9)(20,"div",10)(21,"span"),t(22,"Pattern"),e(),n(23,"span"),t(24,"Category"),e(),n(25,"span"),t(26,"Problem it solves"),e(),n(27,"span"),t(28,"Key trade-off"),e()(),_(29,Ve,20,18,"div",11,I),e()()()),l&2&&(r(),O("breadcrumbs",A(4,Q)),r(7),x(s.categories),r(2),c(10,s.activeCategory==="Creational"?10:-1),r(),c(11,s.activeCategory==="Structural"?11:-1),r(),c(12,s.activeCategory==="Behavioral"?12:-1),r(2),x(s.visiblePatterns),r(15),x(s.patterns))},dependencies:[R,U,W,q,B,V,N,$,K],styles:['@charset "UTF-8";.dp-page[_ngcontent-%COMP%]{max-width:1000px;margin:0 auto;display:flex;flex-direction:column;gap:1.5rem}.cat-tabs[_ngcontent-%COMP%]{display:flex;gap:.75rem;flex-wrap:wrap}.cat-tab[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.5rem;padding:.6rem 1.2rem;background:#fff;border:2px solid #e2e8f0;border-radius:10px;cursor:pointer;font-size:.9rem;font-weight:600;color:#64748b;transition:all .15s}.cat-tab[_ngcontent-%COMP%]:hover{border-color:#94a3b8;color:#334155}.cat-tab.active[_ngcontent-%COMP%]{border-color:currentColor;background:#fafafa;color:#1e293b}.cat-tab.active[_ngcontent-%COMP%]:nth-child(1){border-color:#7c3aed;color:#7c3aed;background:#f5f3ff}.cat-tab.active[_ngcontent-%COMP%]:nth-child(2){border-color:#2563eb;color:#2563eb;background:#eff6ff}.cat-tab.active[_ngcontent-%COMP%]:nth-child(3){border-color:#d97706;color:#d97706;background:#fffbeb}.cat-icon[_ngcontent-%COMP%]{font-size:1.1rem}.cat-name[_ngcontent-%COMP%]{font-weight:700}.cat-count[_ngcontent-%COMP%]{background:#e2e8f0;border-radius:99px;padding:.05rem .45rem;font-size:.75rem;font-weight:700;color:#475569}.cat-desc[_ngcontent-%COMP%]{margin:0;padding:.85rem 1rem;background:#f8fafc;border-left:3px solid #94a3b8;border-radius:0 8px 8px 0;font-size:.875rem;color:#475569;line-height:1.65}.cat-desc[_ngcontent-%COMP%]   strong[_ngcontent-%COMP%]{color:#1e293b}.patterns-grid[_ngcontent-%COMP%]{display:grid;grid-template-columns:1fr;gap:1.5rem}.pattern-card[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:1.5rem;display:flex;flex-direction:column;gap:1.1rem;border-top:4px solid #e2e8f0}.pattern-card.card-creational[_ngcontent-%COMP%]{border-top-color:#7c3aed}.pattern-card.card-structural[_ngcontent-%COMP%]{border-top-color:#2563eb}.pattern-card.card-behavioral[_ngcontent-%COMP%]{border-top-color:#d97706}.card-header[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.75rem}.p-icon[_ngcontent-%COMP%]{font-size:1.8rem;line-height:1}.p-title-group[_ngcontent-%COMP%]{flex:1;display:flex;flex-direction:column;gap:.2rem}.p-name[_ngcontent-%COMP%]{margin:0;font-size:1.15rem;font-weight:700;color:#0f172a}.p-badge[_ngcontent-%COMP%]{display:inline-block;padding:.1rem .55rem;border-radius:99px;font-size:.7rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase}.badge-creational[_ngcontent-%COMP%]{background:#ede9fe;color:#7c3aed}.badge-structural[_ngcontent-%COMP%]{background:#dbeafe;color:#2563eb}.badge-behavioral[_ngcontent-%COMP%]{background:#fef3c7;color:#d97706}.interactive-tag[_ngcontent-%COMP%]{font-size:.72rem;font-weight:600;color:#0891b2;background:#ecfeff;border:1px solid #a5f3fc;border-radius:6px;padding:.2rem .5rem;white-space:nowrap}.p-intent[_ngcontent-%COMP%]{margin:0;font-size:.88rem;color:#475569;line-height:1.65}.diagram-area[_ngcontent-%COMP%]{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:1.25rem}.diagram[_ngcontent-%COMP%]{display:flex;flex-direction:column;align-items:center;gap:.5rem}.uml-box[_ngcontent-%COMP%]{border:2px solid #cbd5e1;border-radius:6px;background:#fff;min-width:130px;text-align:center;font-size:.78rem;overflow:hidden}.uml-box.uml-interface[_ngcontent-%COMP%]{border-color:#2563eb}.uml-box.uml-concrete[_ngcontent-%COMP%]{border-color:#64748b}.uml-box.uml-client[_ngcontent-%COMP%]{border-color:#16a34a;background:#f0fdf4}.uml-box.uml-subsystem[_ngcontent-%COMP%]{border-color:#d97706;background:#fffbeb;font-size:.75rem;padding:.35rem .75rem}.uml-box.uml-small[_ngcontent-%COMP%]{min-width:90px;font-size:.74rem}.uml-title[_ngcontent-%COMP%]{padding:.3rem .6rem;font-weight:700;color:#1e293b;font-size:.8rem}.uml-stereotype[_ngcontent-%COMP%]{padding:.15rem .6rem 0;font-size:.68rem;color:#2563eb;font-style:italic}.uml-divider[_ngcontent-%COMP%]{border-top:1px solid #e2e8f0;margin:0}.uml-field[_ngcontent-%COMP%]{padding:.15rem .6rem;color:#64748b;font-size:.74rem;text-align:left}.uml-method[_ngcontent-%COMP%]{padding:.15rem .6rem;color:#334155;font-size:.74rem;text-align:left;font-family:Menlo,Fira Code,monospace}.uml-method.uml-static[_ngcontent-%COMP%]{text-decoration:underline;color:#7c3aed}.uml-method.uml-highlight[_ngcontent-%COMP%]{color:#7c3aed;font-weight:600;background:#f5f3ff}.uml-note[_ngcontent-%COMP%]{padding:.1rem .6rem .3rem;font-size:.7rem;color:#94a3b8;font-style:italic}.uml-row[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.5rem}.uml-row.gap[_ngcontent-%COMP%]{gap:.75rem}.uml-row.gap-wide[_ngcontent-%COMP%]{gap:1.25rem}.uml-arrow-down[_ngcontent-%COMP%]{color:#64748b;font-size:.9rem;line-height:1}.uml-arrow-line[_ngcontent-%COMP%]{width:2px;height:24px;background:#94a3b8}.uml-arrow-line.short[_ngcontent-%COMP%]{height:14px}.uml-arrow-h[_ngcontent-%COMP%]{color:#64748b;font-size:1rem;padding:0 .25rem}.self-arrow[_ngcontent-%COMP%]{font-size:.75rem;color:#7c3aed;background:#f5f3ff;border-radius:6px;padding:.2rem .6rem;margin-top:.25rem}.diagram-note[_ngcontent-%COMP%]{font-size:.74rem;color:#64748b;font-style:italic;margin-top:.25rem}.chain-label[_ngcontent-%COMP%]{font-size:.74rem;color:#64748b;margin-top:.25rem}.chain-label[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{font-size:.74rem;background:#f1f5f9;padding:.1rem .35rem;border-radius:4px}.clone-arrow[_ngcontent-%COMP%], .proxy-arrow[_ngcontent-%COMP%]{font-size:.78rem;color:#64748b;white-space:nowrap;padding:0 .4rem}.dec-chain[_ngcontent-%COMP%]{display:flex;flex-direction:column;align-items:center;gap:0;width:100%;max-width:300px}.dec-layer[_ngcontent-%COMP%]{width:100%;text-align:center;padding:.45rem 1rem;border-radius:6px;font-size:.8rem;font-weight:600;font-family:Menlo,Fira Code,monospace;position:relative}.dec-layer[_ngcontent-%COMP%]:not(:last-child):after{content:"\\2193";display:block;color:#94a3b8;font-size:.9rem;margin:.2rem 0}.dec-outer[_ngcontent-%COMP%]{background:#ede9fe;color:#7c3aed;border:2px solid #7c3aed}.dec-mid[_ngcontent-%COMP%]{background:#dbeafe;color:#2563eb;border:2px solid #2563eb;width:80%}.dec-inner[_ngcontent-%COMP%]{background:#f0fdf4;color:#16a34a;border:2px solid #16a34a;width:60%}.facade-arrows[_ngcontent-%COMP%]{display:flex;gap:.5rem;flex-wrap:wrap;justify-content:center;margin-top:.25rem;padding-top:.5rem;border-top:2px dashed #cbd5e1;width:100%}.obs-pub[_ngcontent-%COMP%]{width:100%;max-width:280px}.obs-arrows[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.25rem;padding:.25rem 0}.obs-arrow-line[_ngcontent-%COMP%]{width:60px;height:2px;background:#94a3b8;position:relative}.obs-arrow-line[_ngcontent-%COMP%]:after{content:"";position:absolute;right:-5px;top:-4px;border:5px solid transparent;border-left-color:#94a3b8}.obs-notify[_ngcontent-%COMP%]{font-size:.7rem;color:#64748b;font-style:italic;padding:0 .5rem}.obs-sub[_ngcontent-%COMP%]{border-color:#d97706;background:#fffbeb}.state-flow[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;justify-content:center}.state-bubble[_ngcontent-%COMP%]{padding:.4rem .8rem;border-radius:99px;font-size:.78rem;font-weight:700;border:2px solid transparent}.state-pending[_ngcontent-%COMP%]{background:#fef9c3;color:#854d0e;border-color:#fde047}.state-paid[_ngcontent-%COMP%]{background:#dbeafe;color:#1d4ed8;border-color:#93c5fd}.state-shipped[_ngcontent-%COMP%]{background:#ede9fe;color:#6d28d9;border-color:#c4b5fd}.state-done[_ngcontent-%COMP%]{background:#dcfce7;color:#15803d;border-color:#86efac}.state-arrow[_ngcontent-%COMP%]{font-size:.7rem;color:#64748b;font-style:italic;white-space:nowrap}.cmd-flow[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;justify-content:center;width:100%}.demo-box[_ngcontent-%COMP%]{background:#0f172a;border-radius:10px;padding:1.1rem 1.25rem;display:flex;flex-direction:column;gap:.75rem}.demo-title[_ngcontent-%COMP%]{font-size:.78rem;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:.05em}.demo-controls[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}.demo-btn[_ngcontent-%COMP%]{padding:.4rem 1rem;background:#7c3aed;color:#fff;border:none;border-radius:6px;font-size:.82rem;font-weight:600;cursor:pointer;font-family:Menlo,Fira Code,monospace;transition:background .15s}.demo-btn[_ngcontent-%COMP%]:hover{background:#6d28d9}.demo-reset[_ngcontent-%COMP%]{padding:.4rem .8rem;background:transparent;color:#64748b;border:1px solid #334155;border-radius:6px;font-size:.8rem;cursor:pointer;transition:all .15s}.demo-reset[_ngcontent-%COMP%]:hover{border-color:#64748b;color:#94a3b8}.demo-stat[_ngcontent-%COMP%]{font-size:.78rem;color:#94a3b8;font-family:Menlo,Fira Code,monospace}.demo-log[_ngcontent-%COMP%]{background:#020617;border-radius:6px;padding:.6rem .8rem;font-size:.78rem;display:flex;flex-direction:column;gap:.2rem;min-height:2.5rem}.log-line[_ngcontent-%COMP%]{color:#e2e8f0;font-family:Menlo,Fira Code,monospace;display:flex;align-items:baseline;gap:.4rem;animation:_ngcontent-%COMP%_fadeInLine .2s ease}.log-line.log-highlight[_ngcontent-%COMP%]{color:#a5f3fc}.log-arrow[_ngcontent-%COMP%]{color:#7c3aed;font-weight:700;flex-shrink:0}.log-empty[_ngcontent-%COMP%]{color:#475569;font-size:.75rem;font-style:italic;font-family:Menlo,Fira Code,monospace}.demo-insight[_ngcontent-%COMP%]{font-size:.8rem;color:#6ee7b7;background:#10b98114;border:1px solid rgba(16,185,129,.2);border-radius:6px;padding:.5rem .75rem}@keyframes _ngcontent-%COMP%_fadeInLine{0%{opacity:0;transform:translate(-4px)}to{opacity:1;transform:translate(0)}}.obs-subscribers[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.4rem}.obs-sub-card[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.6rem;background:#1e293b;border:1px solid #334155;border-radius:7px;padding:.5rem .75rem;transition:all .2s}.obs-sub-card.obs-active[_ngcontent-%COMP%]{border-color:#4ade80}.obs-sub-card.obs-notified[_ngcontent-%COMP%]{border-color:#7c3aed;background:#7c3aed1a;animation:_ngcontent-%COMP%_pulse-obs .3s ease}@keyframes _ngcontent-%COMP%_pulse-obs{0%{transform:scale(1)}50%{transform:scale(1.01)}to{transform:scale(1)}}.obs-toggle[_ngcontent-%COMP%]{width:28px;height:28px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#4ade80;font-size:.8rem;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .15s;flex-shrink:0}.obs-sub-card[_ngcontent-%COMP%]:not(.obs-active)   .obs-toggle[_ngcontent-%COMP%]{color:#ef4444}.obs-toggle[_ngcontent-%COMP%]:hover{border-color:#64748b}.obs-sub-info[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.05rem}.obs-sub-name[_ngcontent-%COMP%]{font-size:.8rem;font-weight:600;color:#e2e8f0;font-family:Menlo,Fira Code,monospace}.obs-received[_ngcontent-%COMP%]{font-size:.72rem;color:#c084fc;font-style:italic}.obs-status[_ngcontent-%COMP%]{font-size:.72rem;color:#64748b}.demo-select[_ngcontent-%COMP%]{padding:.38rem .6rem;background:#1e293b;border:1px solid #334155;border-radius:6px;color:#e2e8f0;font-size:.82rem;cursor:pointer;font-family:Menlo,Fira Code,monospace}.demo-select[_ngcontent-%COMP%]:focus{outline:2px solid #7c3aed;outline-offset:1px}.strategy-controls[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.6rem}.strategy-row[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.75rem;flex-wrap:wrap}.demo-label[_ngcontent-%COMP%]{font-size:.75rem;font-weight:600;color:#94a3b8;width:60px;flex-shrink:0}.demo-input[_ngcontent-%COMP%]{flex:1;min-width:0;padding:.38rem .6rem;background:#1e293b;border:1px solid #334155;border-radius:6px;color:#e2e8f0;font-size:.82rem;font-family:Menlo,Fira Code,monospace}.demo-input[_ngcontent-%COMP%]:focus{outline:2px solid #7c3aed;outline-offset:1px;border-color:transparent}.strategy-pills[_ngcontent-%COMP%]{display:flex;gap:.4rem;flex-wrap:wrap}.strategy-pill[_ngcontent-%COMP%]{padding:.3rem .75rem;border:1px solid #334155;border-radius:99px;background:#1e293b;color:#94a3b8;font-size:.75rem;font-weight:600;cursor:pointer;transition:all .15s}.strategy-pill[_ngcontent-%COMP%]:hover{border-color:#64748b;color:#e2e8f0}.strategy-pill.active[_ngcontent-%COMP%]{background:#7c3aed;border-color:#7c3aed;color:#fff}.strategy-result[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.75rem}.sorted-bars[_ngcontent-%COMP%]{display:flex;align-items:flex-end;gap:4px;height:160px;background:#020617;border-radius:6px;padding:.5rem .75rem .25rem}.sort-bar[_ngcontent-%COMP%]{flex:1;border-radius:3px 3px 0 0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:2px;transition:height .3s ease}.bar-label[_ngcontent-%COMP%]{font-size:.65rem;font-weight:700;color:#ffffffd9}.participants[_ngcontent-%COMP%], .when-to-use[_ngcontent-%COMP%], .real-world[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:.4rem}.section-label[_ngcontent-%COMP%]{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#94a3b8}.participant-list[_ngcontent-%COMP%], .wtu-list[_ngcontent-%COMP%]{margin:0;padding-left:1.1rem;display:flex;flex-direction:column;gap:.2rem}.participant-list[_ngcontent-%COMP%]   li[_ngcontent-%COMP%], .wtu-list[_ngcontent-%COMP%]   li[_ngcontent-%COMP%]{font-size:.82rem;color:#475569;line-height:1.55}.rw-tags[_ngcontent-%COMP%]{display:flex;flex-wrap:wrap;gap:.4rem}.rw-tag[_ngcontent-%COMP%]{display:inline-block;padding:.2rem .6rem;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;font-size:.75rem;color:#475569}.code-details[_ngcontent-%COMP%]{border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}.code-summary[_ngcontent-%COMP%]{padding:.6rem .9rem;font-size:.8rem;font-weight:600;color:#475569;cursor:pointer;-webkit-user-select:none;user-select:none;background:#f8fafc;list-style:none;display:flex;align-items:center;gap:.4rem}.code-summary[_ngcontent-%COMP%]:before{content:"\\25b6";font-size:.65rem;transition:transform .15s}details[open][_ngcontent-%COMP%]   .code-summary[_ngcontent-%COMP%]:before{transform:rotate(90deg)}.code-summary[_ngcontent-%COMP%]::-webkit-details-marker{display:none}.code-summary[_ngcontent-%COMP%]:hover{background:#f1f5f9;color:#334155}.code-block[_ngcontent-%COMP%]{margin:0;padding:1rem 1.1rem;background:#0f172a;overflow-x:auto;font-size:.78rem;line-height:1.7}.code-block[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{color:#e2e8f0;font-family:Menlo,Fira Code,Cascadia Code,monospace;white-space:pre}.ref-card[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:1.5rem;display:flex;flex-direction:column;gap:1rem}.ref-title[_ngcontent-%COMP%]{margin:0;font-size:1rem;font-weight:700;color:#0f172a}.ref-table[_ngcontent-%COMP%]{display:flex;flex-direction:column;font-size:.82rem}.ref-header[_ngcontent-%COMP%]{display:grid;grid-template-columns:1.4fr 1fr 2.5fr 2fr;gap:.5rem;padding:.5rem .75rem;background:#f8fafc;border-radius:6px;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#64748b}.ref-row[_ngcontent-%COMP%]{display:grid;grid-template-columns:1.4fr 1fr 2.5fr 2fr;gap:.5rem;padding:.55rem .75rem;border-bottom:1px solid #f1f5f9;align-items:start}.ref-row[_ngcontent-%COMP%]:last-child{border-bottom:none}.ref-row[_ngcontent-%COMP%]:hover{background:#fafafa}.ref-name[_ngcontent-%COMP%]{font-weight:600;color:#1e293b}.ref-cat[_ngcontent-%COMP%]{align-self:center}.ref-problem[_ngcontent-%COMP%]{color:#475569;line-height:1.4}.ref-tradeoff[_ngcontent-%COMP%]{color:#64748b;font-size:.78rem;font-style:italic;line-height:1.4}@media (max-width: 640px){.ref-header[_ngcontent-%COMP%], .ref-row[_ngcontent-%COMP%]{grid-template-columns:1fr 1fr}.ref-header[_ngcontent-%COMP%]   .ref-problem[_ngcontent-%COMP%], .ref-header[_ngcontent-%COMP%]   .ref-tradeoff[_ngcontent-%COMP%], .ref-row[_ngcontent-%COMP%]   .ref-problem[_ngcontent-%COMP%], .ref-row[_ngcontent-%COMP%]   .ref-tradeoff[_ngcontent-%COMP%]{display:none}.cat-tab[_ngcontent-%COMP%]{flex:1;justify-content:center}.strategy-row[_ngcontent-%COMP%]{flex-direction:column;align-items:flex-start}.strategy-row[_ngcontent-%COMP%]   .demo-input[_ngcontent-%COMP%]{width:100%}.state-flow[_ngcontent-%COMP%]{flex-direction:column;align-items:center}.state-arrow[_ngcontent-%COMP%]{transform:rotate(90deg)}}']})}}return o})();export{He as DesignPatternsComponent};
