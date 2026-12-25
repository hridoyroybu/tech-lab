import type { Pattern } from './types';

export const STRUCTURAL: Pattern[] = [
  {
    id: 'adapter', name: 'Adapter', category: 'Structural', icon: '🔌',
    plain: 'A translator between two things that do not fit together.',
    official: 'Convert the interface of a class into another interface clients expect.',
    picture: 'A travel plug. Your charger stays the same, the wall stays the same, and the small thing in between makes them fit.',
    problem: 'You must use something that you cannot change: a bought library, an old system, a service from another company. It has other names, other units and other error codes than your program.',
    without: {
      title: 'The strange language spreads', marks: [3, 4, 9, 10],
      code: `// In the shop:
const bank = new OldBankLibrary();
const code = bank.SEND_MONEY((cents / 100).toFixed(2), 'EUR');
if (code === 0) showThanks();
else if (code === 51) showNoMoney();

// In the subscription job:
const euros = subscription.cents / 100;
const result = bank.SEND_MONEY(String(euros), 'EUR');   // "9.9", not "9.90"
if (result) retryTomorrow();                            // is 0 good or bad?`,
      pain: 'Everybody must know that 51 means "no money" and that `0` is good. If the bank changes, you search the whole program.',
    },
    withTitle: 'One translator', marks: ['implements PaymentGateway', 'const code = this.bank', 'return { ok: code === 0'],
    solved: 'The strange language stops at the adapter. The shop says `pay(1250)` and gets a clear answer. A new bank means a new adapter, and the shop stays as it is.',
    diagram: {
      rows: [
        [{ id: 'Shop', note: 'Speaks only its own language.' }, { id: 'PaymentGateway', kind: 'interface', methods: ['pay(cents)'], note: 'Defined by the shop, not by the bank.' }],
        [{ id: 'NewBankAdapter', note: 'A second bank is one more translator.' }, { id: 'OldBankAdapter', methods: ['pay(cents)'], note: 'Translates cents → "12.50" and 51 → "Not enough money".' }, { id: 'OldBankLibrary', kind: 'outside', methods: ['SEND_MONEY(text, text)'], note: 'Bought. Cannot be changed.' }],
      ],
      relations: [
        { from: 'Shop', to: 'PaymentGateway', kind: 'has' }, { from: 'OldBankAdapter', to: 'PaymentGateway', kind: 'implements' },
        { from: 'NewBankAdapter', to: 'PaymentGateway', kind: 'implements' }, { from: 'OldBankAdapter', to: 'OldBankLibrary', kind: 'has' },
      ],
    },
    flow: {
      actors: [{ id: 'shop', name: 'Shop' }, { id: 'ad', name: 'OldBankAdapter' }, { id: 'lib', name: 'OldBankLibrary' }],
      steps: [
        { from: 'shop', to: 'ad', text: 'pay(15000)', explain: 'The shop thinks in cents.' },
        { from: 'ad', to: 'ad', text: '15000 → "150.00"', explain: 'Translate the question.' },
        { from: 'ad', to: 'lib', text: 'SEND_MONEY("150.00", "EUR")', explain: 'Now it is said the way the library wants to hear it.' },
        { from: 'lib', to: 'ad', text: '51', kind: 'answer', explain: 'The library answers with a number.' },
        { from: 'ad', to: 'ad', text: '51 → "Not enough money"', explain: 'Translate the answer.' },
        { from: 'ad', to: 'shop', text: '{ ok: false, message }', kind: 'answer', explain: 'The shop gets an answer in its own language. It has never seen the number 51.' },
      ],
    },
    use: ['Connecting a library or a service that you do not control.', 'Replacing an old system step by step: both stay behind the same interface.'],
    avoid: ['Both sides are your own code. Then change one of them.', 'The adapter starts to contain rules of the business. It should only translate.'],
    known: ['Database drivers: one `query()`, many databases', '`util.promisify()`: from callback to Promise', 'Card readers, power plugs, currency converters'],
    here: {
      file: 'scale-hub/src/domains/payments/psp-client.ts',
      code: `function fromCharge(body: PspCharge): ChargeOutcome {
  return body.status === 'succeeded'
    ? { kind: 'succeeded', pspRef: body.id }
    : { kind: 'declined', code: body.decline_code ?? 'declined' };
}`,
      text: 'Scale Hub talks to a payment company over the network. This file translates HTTP codes, timeouts and JSON names into three clear words: `succeeded`, `declined`, `unknown`. The payment code never sees an HTTP code. And look: an adapter can be a function.',
    },
    principle: { id: 'D', text: 'The shop owns the interface. The tool adapts to it, not the other way around.' },
    interview: { q: 'Adapter or Facade?', a: '"An **adapter** makes something fit an interface that already exists; usually one class in, one class out. A **facade** invents a new, simpler interface for several classes. Adapter: it must fit. Facade: it must be easy."' },
  },
  {
    id: 'decorator', name: 'Decorator', category: 'Structural', icon: '🎀',
    plain: 'Wrap something to add an ability. From outside, it looks the same.',
    official: 'Attach additional responsibilities to an object dynamically, as a flexible alternative to subclassing.',
    picture: 'You put on a pullover, then a raincoat. You are still you, but warm and dry. And you can combine them as you like.',
    problem: 'You want to add extras: repeat after an error, remember answers, write a log. Not every caller needs all of them. With inheritance you need a class for **every combination**.',
    without: {
      title: 'A class for every combination', marks: [2, 3, 4, 5],
      code: `class WeatherServer { today(city: string) { /* … */ } }
class WeatherWithRetry extends WeatherServer { /* … */ }
class WeatherWithCache extends WeatherServer { /* … */ }
class WeatherWithRetryAndCache extends WeatherServer { /* copy of both */ }
class WeatherWithRetryAndCacheAndLog extends WeatherServer { /* … */ }
// 3 extras = 8 classes. 4 extras = 16 classes.`,
      pain: 'And tomorrow you want the same retry for the news service. Start again.',
    },
    withTitle: 'Layers that can be combined', marks: ['class WithRetry implements Weather', 'class WithCache implements Weather', 'new WithCache(new WithRetry('],
    solved: 'Each layer keeps the same promise (`Weather`) and holds another `Weather` inside. So layers fit into each other in any order: 3 extras = 3 classes.',
    diagram: {
      rows: [
        [{ id: 'Weather', kind: 'interface', methods: ['today(city)'], note: 'The server and all layers look the same from outside.' }],
        [{ id: 'WeatherServer', note: 'The real thing, in the middle.' }, { id: 'WithRetry', fields: ['inner: Weather'], note: 'Asks `inner`. If it fails, asks again.' }, { id: 'WithCache', fields: ['inner: Weather', 'known'], note: 'Asks `inner` only if it does not know the answer.' }],
      ],
      relations: [
        { from: 'WeatherServer', to: 'Weather', kind: 'implements' }, { from: 'WithRetry', to: 'Weather', kind: 'implements' }, { from: 'WithCache', to: 'Weather', kind: 'implements' },
        { from: 'WithCache', to: 'Weather', kind: 'has', label: 'inner' }, { from: 'WithRetry', to: 'Weather', kind: 'has', label: 'inner' },
      ],
    },
    flow: {
      actors: [{ id: 'you', name: 'Your code' }, { id: 'cache', name: 'WithCache' }, { id: 'retry', name: 'WithRetry' }, { id: 'server', name: 'WeatherServer' }],
      frames: [{ label: 'first time', first: 1, last: 8 }, { label: 'second time', first: 9, last: 10 }],
      steps: [
        { from: 'you', to: 'cache', text: 'today("Rome")', explain: 'You only see a `Weather`. You do not know that it has layers.' },
        { from: 'cache', to: 'retry', text: 'today("Rome")', explain: 'The cache does not know Rome yet, so it asks the next layer.' },
        { from: 'retry', to: 'server', text: 'today("Rome")', explain: 'The retry layer passes it on too.' },
        { from: 'server', to: 'retry', text: 'error!', kind: 'answer', explain: 'The network failed.' },
        { from: 'retry', to: 'server', text: 'today("Rome") again', explain: 'This is the only thing this layer adds.' },
        { from: 'server', to: 'retry', text: 'sunny', kind: 'answer', explain: 'This time it works.' },
        { from: 'retry', to: 'cache', text: 'sunny', kind: 'answer', explain: 'The cache never hears about the error. It writes the answer down.' },
        { from: 'cache', to: 'you', text: 'sunny', kind: 'answer', explain: 'Like the skins of an onion: in, and out again.' },
        { from: 'you', to: 'cache', text: 'today("Rome")', explain: 'You ask again.' },
        { from: 'cache', to: 'you', text: 'sunny', kind: 'answer', explain: 'Answered by the outer layer. The server was not asked.' },
      ],
    },
    use: ['Extras that can be combined freely: log, cache, retry, measure time, compress.', 'You cannot or do not want to change the original class.'],
    avoid: ['There is only one extra, and always the same. Write it into the class.', 'More than three or four layers. Searching for a bug becomes hard.'],
    known: ['Angular interceptors, Express middleware (very close relatives)', 'Node streams: file → zip → encrypt', 'Careful: `@Component` is also called "decorator", but it is a language feature that adds information to a class'],
    here: {
      file: 'frontend/src/core/http/auth.interceptor.ts',
      code: `export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (token) {
    req = req.clone({ setHeaders: { Authorization: \`Bearer \${token}\` } });
  }
  return next(req);`,
      text: 'Every request of this app goes through this layer. It adds the login token and passes the request to `next`. `HttpClient` does not know about it, and the pages do not either.',
    },
    principle: { id: 'O', text: 'New abilities come as new layers. The original class is never opened.' },
    interview: { q: 'Does the order of the layers matter?', a: '"Yes. With the cache outside and retry inside, a known answer costs nothing. With a log outside, I count all questions; with the log inside, I count only those that reach the server. I decide the order in one place and write down why."' },
  },
  {
    id: 'facade', name: 'Facade', category: 'Structural', icon: '🏛️',
    plain: 'One simple door in front of many complicated rooms.',
    official: 'Provide a unified interface to a set of interfaces in a subsystem, making it easier to use.',
    picture: 'The reception of a hotel. You say "a taxi at 8 and a wake-up call". You do not phone the driver, the kitchen and the technician.',
    problem: 'A task needs several classes in the **right order**. Everybody who wants to do the task must know all of them, and somebody will forget a step.',
    without: {
      title: 'Every caller knows everything', marks: [2, 3, 9],
      code: `// Upload page
const video = converter.toMp4(file);          // converts first …
scanner.scan(file);                           // … then checks for viruses. Too late!
const picture = thumbnails.create(video);
library.add(video, picture);

// Import job, written by somebody else
const imported = converter.toMp4(file);
library.add(imported, 'none.jpg');            // no virus check at all`,
      pain: 'The knowledge "scan first" lives in the heads of people. The import job is an open door.',
    },
    withTitle: 'One method, right order', marks: ['publish(file: string)', 'this.scanner.scan(file)'],
    solved: 'The order is written down once. The page and the job both call `publish(file)`. The four parts still exist and can be used directly, if somebody really needs that.',
    diagram: {
      rows: [
        [{ id: 'UploadPage' }, { id: 'ImportJob' }],
        [{ id: 'VideoUpload', methods: ['publish(file)'], note: 'The door. Knows the order, but does none of the work.' }],
        [{ id: 'VirusScanner', methods: ['scan()'] }, { id: 'Converter', methods: ['toMp4()'] }, { id: 'Thumbnails', methods: ['create()'] }, { id: 'Library', methods: ['add()'] }],
      ],
      relations: [
        { from: 'UploadPage', to: 'VideoUpload', kind: 'uses' }, { from: 'ImportJob', to: 'VideoUpload', kind: 'uses' },
        { from: 'VideoUpload', to: 'VirusScanner', kind: 'has' }, { from: 'VideoUpload', to: 'Converter', kind: 'has' },
        { from: 'VideoUpload', to: 'Thumbnails', kind: 'has' }, { from: 'VideoUpload', to: 'Library', kind: 'has' },
      ],
    },
    flow: {
      actors: [{ id: 'page', name: 'UploadPage' }, { id: 'f', name: 'VideoUpload' }, { id: 's', name: 'VirusScanner' }, { id: 'c', name: 'Converter' }, { id: 't', name: 'Thumbnails' }, { id: 'l', name: 'Library' }],
      steps: [
        { from: 'page', to: 'f', text: 'publish(file)', explain: 'One call is all that the page knows.' },
        { from: 'f', to: 's', text: 'scan(file)', explain: 'First the safety check. If it fails, nothing else happens.' },
        { from: 'f', to: 'c', text: 'toMp4(file)', explain: 'Only a clean file is converted.' },
        { from: 'f', to: 't', text: 'create(video)', explain: 'The picture needs the converted video.' },
        { from: 'f', to: 'l', text: 'add(video, picture)', explain: 'At the end everything is put together.' },
        { from: 'f', to: 'page', text: '"holiday.mp4 is online"', kind: 'answer', explain: 'One answer for five steps.' },
      ],
    },
    use: ['Several parts must work together in a fixed order.', 'You want to protect your program from a big, complicated library.'],
    avoid: ['The facade becomes the place for everything: 60 methods and all the rules. Make several small doors.', 'It only passes one call on to one class.'],
    known: ['`fetch()` hides connections, certificates and headers', 'jQuery, the AWS SDK', 'Every good "service" class in a backend'],
    here: {
      file: 'inventory-hub/src/orders/order-workflow.ts',
      code: `  ship(orderId: string) { return this.finishOrder(orderId, 'ship'); }
  release(orderId: string) { return this.finishOrder(orderId, 'release'); }
  cancel(orderId: string) { return this.finishOrder(orderId, 'cancel'); }`,
      text: 'The controller says `workflow.ship(id)`. Behind this door: find the right database, lock the order, check the rule, change the stock, and start a saga if a second database is needed. Six classes, one call.',
    },
    principle: { id: 'S', text: 'The caller keeps its one job. Knowing the order of the steps is the one job of the facade.' },
    interview: { q: 'How do you stop a facade from becoming a god class?', a: '"It may only decide the **order** of steps. Calculations and rules stay in the parts. When it gets many methods, I look at who calls them and split it: one door per group of callers."' },
  },
  {
    id: 'proxy', name: 'Proxy', category: 'Structural', icon: '🪞',
    plain: 'A stand-in that decides if, when and how the real thing is reached.',
    official: 'Provide a surrogate or placeholder for another object to control access to it.',
    picture: 'The assistant of a busy manager. You speak to the assistant as if it were the manager. Some questions get an answer at once, some are refused, and only the rest reach the manager.',
    problem: 'The real object is **expensive, far away or protected**. You do not want every caller to think about this. They should simply use it.',
    without: {
      title: 'Everybody pays and everybody checks', marks: [2, 7],
      code: `// Show a list with 50 titles:
const videos = titles.map(t => new RealVideo(t));   // loads 50 × 2 GB!
videos.forEach(v => show(v.title));

// And on every page with a play button:
function onPlay(video: RealVideo) {
  if (user.age < 18 && video.title === 'Zombie Night') return;  // copied 5 times
  video.play();
}`,
      pain: 'You wanted to show titles, and loaded 100 GB. One forgotten age check, and children watch zombies.',
    },
    withTitle: 'The stand-in', marks: ['if (this.viewerAge < this.minAge)', 'this.real ??='],
    solved: 'The proxy has the same shape as a video, so the list does not notice a difference. It checks the age, and loads the real video only when somebody presses play, and only once.',
    diagram: {
      rows: [
        [{ id: 'Player', note: 'Holds a `Video`. Does not know which kind.' }, { id: 'Video', kind: 'interface', fields: ['title'], methods: ['play()'] }],
        [{ id: 'VideoProxy', fields: ['real: empty at first'], methods: ['play()'], note: 'Cheap. Checks the age and creates the real one late.' }, { id: 'RealVideo', fields: ['2 GB of data'], methods: ['play()'], note: 'Expensive. Created only when it is really needed.' }],
      ],
      relations: [
        { from: 'Player', to: 'Video', kind: 'has' }, { from: 'VideoProxy', to: 'Video', kind: 'implements' }, { from: 'RealVideo', to: 'Video', kind: 'implements' },
        { from: 'VideoProxy', to: 'RealVideo', kind: 'owns', label: 'later' },
      ],
    },
    flow: {
      actors: [{ id: 'p', name: 'Player' }, { id: 'x', name: 'VideoProxy' }, { id: 'r', name: 'RealVideo' }],
      steps: [
        { from: 'p', to: 'x', text: 'title', explain: 'For the list, the title is enough.' },
        { from: 'x', to: 'p', text: '"Zombie Night"', kind: 'answer', explain: 'The real video does not even exist yet.' },
        { from: 'p', to: 'x', text: 'play()', explain: 'Somebody presses play.' },
        { from: 'x', to: 'x', text: 'old enough?', explain: 'Protection: if not, it stops here.' },
        { from: 'x', to: 'r', text: 'new RealVideo()', explain: 'Now, and only now, the 2 GB are loaded.' },
        { from: 'x', to: 'r', text: 'play()', explain: 'From here on, the proxy only passes the calls on.' },
        { from: 'x', to: 'p', text: '▶', kind: 'answer', explain: 'The player did not notice anything.' },
      ],
    },
    use: ['Load late (lazy), remember answers (cache), check rights, or talk to something over the network.', 'The caller should not have to know about it.'],
    avoid: ['Hiding something slow so well that nobody knows it is slow. A harmless `user.name` that asks a server each time is a trap.'],
    known: ['Angular lazy routes: the page is loaded when you open it', 'A CDN or nginx in front of a server', '`new Proxy()` in JavaScript'],
    here: {
      file: 'backend/src/routes/prod-proxy.routes.ts',
      code: `export const inventoryProxyRouter = createSignedProxy({
  service: 'inventory-hub',
  target: () => config.INVENTORY_HUB_URL,
  secret: () => config.INVENTORY_HMAC_SECRET,`,
      text: 'The same idea between servers. The browser believes it talks to Inventory Hub, but it talks to the gateway. The gateway checks your login, signs the request and passes it on. Without it, the request never arrives.',
    },
    principle: { id: 'L', text: 'This works only if the proxy can stand in for the real object everywhere.' },
    interview: { q: 'Proxy and Decorator look the same in code. What is the difference?', a: '"The purpose. A **decorator** adds something to the result, and the caller decides which layers to use. A **proxy** controls the access: it may refuse, wait or answer by itself, and often it creates the real object. The caller usually does not know that it is there."' },
  },
];
