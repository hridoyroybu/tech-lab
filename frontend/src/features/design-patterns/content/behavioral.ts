import type { Pattern } from './types';

export const BEHAVIORAL: Pattern[] = [
  {
    id: 'observer', name: 'Observer', category: 'Behavioral', icon: '📡',
    plain: 'Something happens, and everybody who is interested hears about it.',
    official: 'Define a one-to-many dependency, so that when one object changes state, all its dependents are notified.',
    picture: 'A newsletter. The writer sends it once. Who reads it, and how many, is not the writer\'s problem. You can sign up and leave at any time.',
    problem: 'One event has many consequences: send a mail, update the screen, count it. And every month there is one more. If the class where it happens must call them all, it knows the **whole company**.',
    without: {
      title: 'The shop calls everybody', marks: [2, 7, 8, 9],
      code: `class Shop {
  constructor(private mail: Mail, private screen: Screen, private stats: Stats) {}

  refill(product: string) {
    // … save the new stock …

    this.mail.tellWaitingCustomers(product);
    this.screen.refresh(product);
    this.stats.count('refill');
    // next month: warehouse, mobile app, partner shops …
  }
}`,
      pain: 'To test "refill", you need three fakes. If the mail server is slow, refilling is slow.',
    },
    withTitle: 'The shop only announces it', marks: ['return () => {', 'for (const listener of', 'this.backInStock.publish('],
    solved: 'The shop knows a list of functions, nothing more. A new listener is one line somewhere else: `shop.backInStock.subscribe(…)`.',
    diagram: {
      rows: [
        [{ id: 'Shop', fields: ['backInStock'], methods: ['refill(product)'], note: 'Announces the news. Does not know who listens.' }, { id: 'Topic', name: 'Topic<T>', fields: ['listeners'], methods: ['subscribe(listener)', 'publish(news)'], note: 'Keeps the list of listeners.' }],
        [{ id: 'Mail' }, { id: 'Screen' }, { id: 'Stats' }],
      ],
      relations: [
        { from: 'Shop', to: 'Topic', kind: 'owns' },
        { from: 'Mail', to: 'Topic', kind: 'uses', label: 'subscribes' }, { from: 'Screen', to: 'Topic', kind: 'uses' }, { from: 'Stats', to: 'Topic', kind: 'uses' },
      ],
    },
    flow: {
      actors: [{ id: 'mail', name: 'Mail' }, { id: 'screen', name: 'Screen' }, { id: 'topic', name: 'backInStock' }, { id: 'shop', name: 'Shop' }],
      frames: [{ label: 'sign up', first: 1, last: 2 }, { label: 'later: something happens', first: 3, last: 6 }],
      steps: [
        { from: 'mail', to: 'topic', text: 'subscribe(…)', explain: '"Call me when something is back."' },
        { from: 'screen', to: 'topic', text: 'subscribe(…)', explain: 'The topic has two listeners now. The shop does not know.' },
        { from: 'shop', to: 'shop', text: 'refill("Lamp")', explain: 'The shop does its own work first.' },
        { from: 'shop', to: 'topic', text: 'publish("Lamp")', explain: 'One call, no matter how many are listening.' },
        { from: 'topic', to: 'screen', text: '"Lamp"', explain: 'The topic goes through its list.' },
        { from: 'topic', to: 'mail', text: '"Lamp"', explain: 'The direction has turned around: now the topic calls the listener.' },
      ],
    },
    use: ['One event, several independent reactions, and the list will grow.', 'The one who announces should not wait for or know the others.'],
    avoid: ['The order of the reactions matters, or you need their answer. Then call them directly.', 'Forgetting to unsubscribe. The listener stays in memory and reacts twice. This is the most common mistake in Angular apps.'],
    known: ['`button.addEventListener("click", …)`', 'RxJS `subscribe()`, Angular `@Output()` and signals', 'Kafka or Redis pub/sub: the same idea between servers'],
    here: {
      file: 'backend/src/sockets/posts.socket.ts',
      code: `function emitToThreadAudience<T>(io: Server, thread: Thread, event: string, payload: T): void {
  if (thread.visibility === 'public') {
    io.to(PUBLIC_ROOM).emit(event, payload);
    return;
  }`,
      text: 'The chat on the WebSockets page. A "room" of Socket.IO is a list of listeners. The server calls `emit` once, and every open browser in the room gets the message.',
    },
    principle: { id: 'O', text: 'New reactions are added without opening the shop.' },
    interview: { q: 'What is the difference between Observer and a message queue like Kafka?', a: '"The idea is the same, but Observer lives inside one program: if it stops, the news is lost, and a slow listener slows down the sender. A message broker sits in between and keeps the messages, so the listener can be offline and read them later."' },
  },
  {
    id: 'strategy', name: 'Strategy', category: 'Behavioral', icon: '♟️',
    plain: 'Several ways to do one thing, and you can swap the way.',
    official: 'Define a family of algorithms, encapsulate each one, and make them interchangeable.',
    picture: 'A route planner: fastest, shortest, or without tolls. The start and the goal stay the same, only the method changes.',
    problem: 'The same job can be done in different ways, and the choice depends on the user or the situation. With `if` and `else`, all ways live in **one function**, and it grows forever.',
    without: {
      title: 'All ways in one function', marks: [4, 6, 8],
      code: `class ProductList {
  show(sortBy: string): Product[] {
    const list = [...this.products];
    if (sortBy === 'price') {
      list.sort((a, b) => a.cents - b.cents);
    } else if (sortBy === 'rating') {
      list.sort((a, b) => b.stars - a.stars);
    } else if (sortBy === 'bestseller') {
      list.sort((a, b) => b.sold - a.sold);
    }  // and what about "pricee"? Nothing happens, no error.
    return list;
  }
}`,
      pain: 'Every new wish opens this class again. And another page that needs "best rated" has to copy it.',
    },
    withTitle: 'The way is a part that you plug in', marks: ['export type Order', 'use(order: Order)', '.sort(this.order)'],
    solved: 'The list knows **that** it sorts, but not **how**. In TypeScript, a strategy with one method is simply a function, no class needed.',
    diagram: {
      rows: [
        [{ id: 'ProductList', fields: ['order'], methods: ['use(order)', 'show()'], note: 'Uses the current rule.' }, { id: 'Order', kind: 'interface', methods: ['(a, b) => number'], note: 'The promise that all rules keep.' }],
        [{ id: 'cheapestFirst' }, { id: 'bestRated' }, { id: 'bestSeller' }],
      ],
      relations: [
        { from: 'ProductList', to: 'Order', kind: 'has' },
        { from: 'cheapestFirst', to: 'Order', kind: 'implements' }, { from: 'bestRated', to: 'Order', kind: 'implements' }, { from: 'bestSeller', to: 'Order', kind: 'implements' },
      ],
    },
    use: ['Several ways for the same job, chosen while the program runs.', 'You want to test each rule alone.'],
    avoid: ['Two ways that will never be more. An `if` is easier to read.', 'The ways need completely different inputs. Then they are not the same job.'],
    known: ['`array.sort(compareFunction)`', 'Angular validators, Passport.js logins', 'Load balancers: round robin, least connections'],
    here: {
      file: 'backend/src/lib/lb-algorithms.ts',
      code: `export function leastConnections(healthy: Upstream[]): Upstream | null {
export function random(healthy: Upstream[]): Upstream | null {
export function roundRobin(healthy: Upstream[]): Upstream | null {`,
      text: 'The Load Balancer page lets you choose the rule. All rules have the same shape: a list of servers goes in, one server comes out. `ipHash` also needs the address of the client, so it does not fit the shape, and the route has to treat it differently. A good example of where the pattern ends.',
    },
    principle: { id: 'O', text: 'The classic example of Open/Closed: a new rule is a new function.' },
    interview: { q: 'Strategy and State have the same diagram. How do you tell them apart?', a: '"Who does the switching? With **Strategy**, somebody from outside chooses, and the strategies do not know each other. With **State**, the object changes by itself, and one state leads to the next."' },
  },
  {
    id: 'command', name: 'Command', category: 'Behavioral', icon: '📋',
    plain: 'Turn an action into an object, so you can keep it.',
    official: 'Encapsulate a request as an object, so that you can queue or log requests, and support undoable operations.',
    picture: 'The order slip in a restaurant. The waiter does not cook. The slip hangs in the kitchen, waits for its turn, can be taken back, and at the end it is used for the bill.',
    problem: 'A method call is gone as soon as it is done. You cannot undo it, repeat it tomorrow, or see what happened. For undo, a queue or a history, you need to **hold the action in your hand**.',
    without: {
      title: 'Undo with copies and ifs', marks: [2, 5, 10, 11],
      code: `class Editor {
  private lastAction = '';

  shout() {
    this.lastAction = 'shout';
    this.text = this.text.toUpperCase();
  }

  undo() {
    if (this.lastAction === 'write') this.text = this.text.slice(0, -this.lastLength);
    else if (this.lastAction === 'shout') this.text = this.text.toLowerCase(); // wrong!
    // only one step back, and every new button needs a case here
  }
}`,
      pain: '"Ana" → "ANA" → undo → "ana". The knowledge of how to take something back is far away from the action.',
    },
    withTitle: 'Each action knows its own way back', marks: ['export interface Command', 'undo() { this.page.text = this.before; }', '  run(command: Command)', '  undo() { const c', '  redo() { const c'],
    solved: 'The history needs three short methods and works for all actions, also for those that will be written next year.',
    diagram: {
      rows: [
        [{ id: 'Button', note: 'Creates a command and gives it to the history.' }, { id: 'History', fields: ['done', 'undone'], methods: ['run(command)', 'undo()', 'redo()'], note: 'Two stacks. Does not know what the commands do.' }],
        [{ id: 'Page', fields: ['text'], note: 'The thing that is changed.' }, { id: 'Command', kind: 'interface', methods: ['run()', 'undo()'] }],
        [{ id: 'Write' }, { id: 'Shout', fields: ['before'], note: 'Keeps the old text, because small letters cannot be calculated back.' }],
      ],
      relations: [
        { from: 'Button', to: 'History', kind: 'uses' }, { from: 'History', to: 'Command', kind: 'has', label: 'many' },
        { from: 'Write', to: 'Command', kind: 'implements' }, { from: 'Shout', to: 'Command', kind: 'implements' },
        { from: 'Write', to: 'Page', kind: 'has' },
      ],
    },
    flow: {
      actors: [{ id: 'b', name: 'Button' }, { id: 'h', name: 'History' }, { id: 'c', name: 'Shout' }, { id: 'p', name: 'Page' }],
      frames: [{ label: 'do', first: 1, last: 4 }, { label: 'undo', first: 5, last: 7 }],
      steps: [
        { from: 'b', to: 'h', text: 'run(new Shout(page))', explain: 'The button does not change the page. It writes an order slip.' },
        { from: 'h', to: 'c', text: 'run()', explain: 'The history starts the command …' },
        { from: 'c', to: 'p', text: '"Hello" → "HELLO"', explain: '… the command remembers the old text and changes the page.' },
        { from: 'h', to: 'h', text: 'put on the stack', explain: 'The slip is kept.' },
        { from: 'b', to: 'h', text: 'undo()', explain: 'Ctrl+Z.' },
        { from: 'h', to: 'c', text: 'undo()', explain: 'Take the last slip and ask it to undo itself.' },
        { from: 'c', to: 'p', text: '"HELLO" → "Hello"', explain: 'Only the command knows how.' },
      ],
    },
    use: ['Undo and redo.', 'Do it later, somewhere else or again: job queues, repeating after an error.', 'You need a list of everything that was done.'],
    avoid: ['Simple actions that nobody wants to undo, queue or log. Call the method.', 'Undo for things that are out in the world. A sent e-mail cannot be undone; you can only send a second one.'],
    known: ['Jobs in BullMQ: an action as data, done later by a worker', 'Redux and NgRx actions', 'Git commits and `git revert`'],
    here: {
      file: 'inventory-hub/src/database/migrations/2-shard-initial.ts',
      code: `export class ShardInitial1765800000001 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
  async down(q: QueryRunner): Promise<void> {`,
      text: 'A database migration is a command. `up()` does it, `down()` takes it back. TypeORM is the history: it has a table with all commands that were already done.',
    },
    principle: { id: 'S', text: 'Doing and undoing one action are together in one small class. The history has only the history as its job.' },
    interview: { q: 'How would you build undo for a text editor?', a: '"Every change is a command with `run` and `undo`. Two stacks: done and undone. Undo moves the top one over, redo moves it back, and a new change clears the undone stack. If a change cannot be calculated back, the command saves what was there before."' },
  },
  {
    id: 'state', name: 'State', category: 'Behavioral', icon: '🚦',
    plain: 'The same button does something else, depending on the situation.',
    official: 'Allow an object to alter its behavior when its internal state changes.',
    picture: 'The button on the side of your phone. Screen off: it wakes up. Screen on: it locks. Somebody calls: it stops the ringing. One button, and the state decides.',
    problem: 'An article can be a draft, in review, or online. "Edit" means something different each time. Without a plan, **every method** starts with the same list of `if (status === …)`.',
    without: {
      title: 'The same question in every method', marks: [5, 6, 11, 12],
      code: `class Article {
  status = 'draft';

  edit(text: string) {
    if (this.status === 'review') return 'Not now';
    if (this.status === 'online') this.status = 'draft';
    this.text = text;
  }
  next() {
    // forgot to check for an empty text
    if (this.status === 'draft') this.status = 'review';
    else if (this.status === 'review') this.status = 'online';
  }
  // remove(), share(), print() … each with the same ifs
}`,
      pain: 'A new status "blocked" means: find all methods and all ifs. To understand "review", you must read the whole class.',
    },
    withTitle: 'Each state answers for itself', marks: ['const review: ArticleState', 'edit() { return', 'edit(text: string) { return this.state', 'next() { return this.state'],
    solved: 'Everything about "review" is in one place. The article has no `if`; it asks its current state. Typing mistakes such as `"reveiw"` are not possible any more.',
    diagram: {
      rows: [
        [{ id: 'Article', fields: ['text', 'state'], methods: ['edit(text)', 'next()'], note: 'Passes every question on to its state.' }, { id: 'ArticleState', kind: 'interface', methods: ['edit(article, text)', 'next(article)'] }],
        [{ id: 'draft', note: 'edit: save. next: to review.' }, { id: 'review', note: 'edit: not now. next: publish.' }, { id: 'online', note: 'edit: back to draft. next: nothing.' }],
      ],
      relations: [
        { from: 'Article', to: 'ArticleState', kind: 'has' },
        { from: 'draft', to: 'ArticleState', kind: 'implements' }, { from: 'review', to: 'ArticleState', kind: 'implements' }, { from: 'online', to: 'ArticleState', kind: 'implements' },
      ],
    },
    states: {
      colWidth: 220, rowHeight: 110,
      nodes: [
        { id: 'start', label: '', col: -0.5, row: 0, kind: 'start' },
        { id: 'draft', label: 'Draft', col: 0.2, row: 0, kind: 'state' },
        { id: 'review', label: 'Review', col: 1.2, row: 0, kind: 'state' },
        { id: 'online', label: 'Online', col: 2.2, row: 0, kind: 'state' },
      ],
      edges: [
        { from: 'start', to: 'draft' }, { from: 'draft', to: 'review', label: 'next' }, { from: 'review', to: 'online', label: 'next' },
        { from: 'online', to: 'draft', label: 'edit', bend: -60 },
      ],
    },
    use: ['The same actions behave differently in three or more states.', 'There are clear rules for how one state leads to the next.'],
    avoid: ['The states only decide what is **allowed**. Then a small table is shorter (see below).', 'Two states. Use a boolean.'],
    known: ['Music player: play, pause, stop', 'TCP connections, orders, tickets, traffic lights', 'XState, a library only for this'],
    here: {
      file: 'inventory-hub/src/database/entities/order.entity.ts',
      code: `const ALLOWED: Record<OrderAction, readonly OrderStatus[]> = {
  allocate: ['pending', 'backordered'],
  ship: ['allocated'],
  release: ['allocated'],
  cancel: ['pending', 'backordered', 'allocated'],`,
      text: 'Orders in Inventory Hub have six statuses, but no state classes. The actions always do the same; only the question "is it allowed now?" changes. For that, a **table** is the simplest form of this pattern.',
    },
    principle: { id: 'S', text: 'One object per state: one reason to change.' },
    interview: { q: 'State classes or a transition table?', a: '"If the states only decide which step is allowed, I take a table: short, and I can see all rules at once. If each state really **behaves** differently, I take one object per state."' },
  },
];
