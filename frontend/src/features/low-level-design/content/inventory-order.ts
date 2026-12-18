import type { LldExample } from './types';

// Short parts of the real files in inventory-hub/src. A unit test checks that
// every line shown here still exists in the real file.
export const REAL_FILES: Record<string, string> = {
  'inventory-hub/src/database/entities/order.entity.ts': `/** The life of an order: which action is allowed in which status. */
const ALLOWED: Record<OrderAction, readonly OrderStatus[]> = {
  allocate: ['pending', 'backordered'],
  ship: ['allocated'],
  release: ['allocated'],
  cancel: ['pending', 'backordered', 'allocated'],
  edit: ['pending', 'backordered'],
  delete: ['pending', 'backordered', 'cancelled'],
};

  can(action: OrderAction): boolean { return ALLOWED[action].includes(this.status); }

  assertCan(action: OrderAction): void {
    if (this.can(action)) return;
    throw new ConflictError(this.status === 'processing'
      ? \`\${this.orderId} is still being processed. Wait a moment and try again.\`
      : \`\${this.orderId} is \${this.status}, so this is not possible: \${action}.\`);
  }`,
  'inventory-hub/src/stock/allocation-planner.ts': `export class AllocationPlanner {
  plan(needs: Need[], items: InventoryItem[], storages: Map<string, Storage>, regionId: string): Pick[] {
    const picks: Pick[] = [];
    for (const need of needs) {
      let missing = need.quantity;
      const candidates = items
        .filter(i => i.sku === need.sku && i.available > 0)
        .sort((a, b) => this.rank(storages.get(a.storageId)!, storages.get(b.storageId)!, regionId));
      for (const item of candidates) {
        if (missing === 0) break;
        const quantity = Math.min(missing, item.available);
        picks.push({ lineNo: need.lineNo, sku: need.sku, storageId: item.storageId, quantity });
        missing -= quantity;
      }
    }
    return picks;
  }`,
  'inventory-hub/src/database/entities/inventory-item.entity.ts': `  get available(): number { return this.onHand - this.reserved; }

  reserve(units: number): void {
    if (units > this.available) {
      throw new ConflictError(\`Only \${this.available} unit(s) of \${this.sku} are available at \${this.storageId}.\`);
    }
    this.reserved += units;
  }

  release(units: number): void { this.reserved -= units; }

  ship(units: number): void {
    this.onHand -= units;
    this.reserved -= units;
  }`,
  'inventory-hub/src/orders/order-workflow.ts': `  allocate(orderId: string) {
    return this.perform(orderId, async (em, home, steps) => {
      const order = await OrderRepository.lock(em, orderId);
      order.assertCan('allocate');
      const allocationId = randomUUID();
      const picks = await this.keeper.reserve(em, { orderId, allocationId, regionId: order.regionId }, order.lines);
      const units = picks.reduce((n, p) => n + p.quantity, 0);
      steps.push({ shardId: home, text: \`Reserved \${units} of \${order.units} unit(s)\` });

      if (!this.planner.missing(order.lines, picks).length) {
        order.markAllocated(allocationId, []);
        await em.save(order);
        return null;
      }
      order.markProcessing();
      await em.save(order);
      return this.startSaga(em, orderId, 'allocate', allocationId);
    });
  }`,
};

export const INVENTORY_ORDER: LldExample = {
  id: 'inventory-order', icon: '📦', title: 'Inventory Hub: allocate an order', level: 'Real project',
  trains: 'Reading the design of a real service: this one runs in Tech Lab',
  problem: 'An order wants 20 keyboards. They lie in several storages, maybe even in another region. Reserve them, so that no other order can take them. This is the **Allocate** button in Inventory Hub.',
  questions: [
    { ask: 'Which storage first?', answer: 'The region of the order, then the storage with the best pick priority.', why: 'A pure calculation. It became `AllocationPlanner`, which never touches the database.' },
    { ask: 'What if there is not enough?', answer: 'The order waits as "backordered" and keeps no stock.', why: 'All or nothing, the same rule as in the cinema.' },
    { ask: 'What if two orders want the same units?', answer: 'The second one waits for a moment and then sees the new numbers.', why: 'Database rows are locked, always in the same order, so two orders cannot block each other forever.' },
    { ask: 'What if the units are in another database?', answer: 'Then one transaction is not enough.', why: 'The `SagaRunner` does it in small steps and can continue after a crash.' },
  ],
  rules: ['Available = on hand − reserved.', 'Nobody can reserve more than is available.', 'An order is filled completely or not at all.', 'Only a pending or backordered order can be allocated.'],
  notNow: ['Choosing the cheapest delivery', 'Sending half of the order now'],
  words: [
    { word: 'order', becomes: 'class Order', why: 'Knows which button is allowed in which status.' },
    { word: 'stock in a storage', becomes: 'class InventoryItem', why: 'The only place in the program that changes the numbers.' },
    { word: 'choose storages', becomes: 'class AllocationPlanner', why: 'Only calculates. Numbers in, plan out.' },
    { word: 'reserve', becomes: 'class StockKeeper', why: 'Does what the plan says, inside one database.' },
    { word: 'several steps', becomes: 'class OrderWorkflow', why: 'The order of the steps, nothing more.' },
    { word: 'several databases', becomes: 'class SagaRunner', why: 'Only used when one database is not enough.' },
  ],
  diagram: {
    rows: [
      [{ id: 'OrderController', methods: ['POST /orders/:id/allocate'], note: 'Receives the request. No rules in here.' }],
      [
        { id: 'OrderWorkflow', methods: ['allocate(id)', 'ship(id)', 'release(id)', 'cancel(id)'], note: 'One method per button. Reads almost like the description of the process.' },
        { id: 'SagaRunner', methods: ['run(shard, sagaId)'], note: 'Finishes work that needs two databases, step by step. Keeps a notebook in the database.' },
      ],
      [
        { id: 'Order', fields: ['status', 'lines'], methods: ['assertCan(action)', 'markAllocated()', 'markShipped()'], note: 'Guards its own life: `assertCan("ship")` fails for a cancelled order, no matter who asks.' },
        { id: 'StockKeeper', methods: ['reserve(needs)', 'release(order)', 'ship(order)'], note: 'Locks rows, changes them and writes the history. Works in exactly one database.' },
        { id: 'AllocationPlanner', methods: ['plan(needs, items)', 'missing(needs, picks)'], note: 'Never touches a database, so its tests need only a few milliseconds.' },
      ],
      [{ id: 'InventoryItem', fields: ['onHand', 'reserved'], methods: ['available', 'reserve(units)', 'ship(units)'], note: 'Throws an error when somebody wants more than there is.' }],
    ],
    relations: [
      { from: 'OrderController', to: 'OrderWorkflow', kind: 'has' },
      { from: 'OrderWorkflow', to: 'SagaRunner', kind: 'has' },
      { from: 'OrderWorkflow', to: 'Order', kind: 'uses' },
      { from: 'OrderWorkflow', to: 'StockKeeper', kind: 'has' },
      { from: 'SagaRunner', to: 'StockKeeper', kind: 'has' },
      { from: 'SagaRunner', to: 'AllocationPlanner', kind: 'has' },
      { from: 'StockKeeper', to: 'AllocationPlanner', kind: 'has' },
      { from: 'StockKeeper', to: 'InventoryItem', kind: 'uses' },
    ],
  },
  diagramTip: 'The boxes get "smarter" from top to bottom: the controller knows nothing, `InventoryItem` knows the numbers. (A few helper classes are left out.)',
  flow: {
    title: 'The Allocate button',
    data: {
      actors: [{ id: 'u', name: 'You', person: true }, { id: 'w', name: 'OrderWorkflow' }, { id: 'o', name: 'Order' }, { id: 'k', name: 'StockKeeper' }, { id: 'p', name: 'Planner' }, { id: 'i', name: 'InventoryItem' }],
      steps: [
        { from: 'u', to: 'w', text: 'allocate(DHK-ORD-1042)', explain: 'You press the button. The prefix DHK tells the service which database has the order.' },
        { from: 'w', to: 'o', text: 'assertCan("allocate")', explain: 'Is the order pending or backordered? If not, it ends here with a clear message.' },
        { from: 'w', to: 'k', text: 'reserve(lines)', explain: 'From here everything is in one transaction: all or nothing.' },
        { from: 'k', to: 'k', text: 'lock the stock rows', explain: 'Always sorted by product, then by storage. Two orders then queue up and cannot block each other.' },
        { from: 'k', to: 'p', text: 'plan(needs, items)', explain: 'A calculation only: 12 from storage A, 8 from storage B.' },
        { from: 'p', to: 'k', text: 'picks', kind: 'answer', explain: 'A list: which product, from where, how many.' },
        { from: 'k', to: 'i', text: 'reserve(12), reserve(8)', explain: 'Each item checks again that it really has enough.' },
        { from: 'k', to: 'w', text: '20 of 20 units', kind: 'answer', explain: 'Reservations, shipments and history are written too.' },
        { from: 'w', to: 'o', text: 'markAllocated()', explain: 'Nothing is missing, so the order is done. If something were missing, the `SagaRunner` would look in the other databases.' },
        { from: 'w', to: 'u', text: 'allocated', kind: 'answer', explain: 'The transaction is saved. Everything happened, or nothing did.' },
      ],
    },
  },
  states: {
    title: 'The life of an order',
    text: 'The small table `ALLOWED` in the code below is this picture, written as data. (A pending order can be cancelled too; that arrow is left out to keep the picture clear.)',
    data: {
      colWidth: 190, rowHeight: 120,
      nodes: [
        { id: 'start', label: '', col: -0.65, row: 0, kind: 'start' },
        { id: 'pending', label: 'Pending', col: 0, row: 0, kind: 'state' },
        { id: 'processing', label: 'Processing', col: 1, row: 1.05, kind: 'state' },
        { id: 'allocated', label: 'Allocated', col: 2, row: 0, kind: 'state' },
        { id: 'backordered', label: 'Backordered', col: 0, row: 2.1, kind: 'state' },
        { id: 'shipped', label: 'Shipped', col: 3, row: 0, kind: 'end' },
        { id: 'cancelled', label: 'Cancelled', col: 2, row: 2.1, kind: 'bad' },
      ],
      edges: [
        { from: 'start', to: 'pending' },
        { from: 'pending', to: 'allocated', label: 'allocate: all here', bend: -20 },
        { from: 'allocated', to: 'pending', label: 'release', bend: -12 },
        { from: 'pending', to: 'processing', label: 'other database needed' },
        { from: 'processing', to: 'allocated', label: 'found' },
        { from: 'processing', to: 'backordered', label: 'not enough', bend: -12 },
        { from: 'backordered', to: 'processing', label: 'try again', bend: -12 },
        { from: 'allocated', to: 'shipped', label: 'ship' },
        { from: 'allocated', to: 'cancelled', label: 'cancel' },
        { from: 'backordered', to: 'cancelled', label: 'cancel' },
      ],
    },
  },
  code: [
    { title: 'inventory-hub/src/orders/order-workflow.ts', text: REAL_FILES['inventory-hub/src/orders/order-workflow.ts'], note: 'The process. No SQL and no calculation, only the order of the steps. (`em` is the open transaction.)' },
    { title: 'inventory-hub/src/stock/allocation-planner.ts', text: REAL_FILES['inventory-hub/src/stock/allocation-planner.ts'], note: 'The calculation. No database, no waiting.' },
    { title: 'inventory-hub/src/database/entities/order.entity.ts', text: REAL_FILES['inventory-hub/src/database/entities/order.entity.ts'], note: 'The state diagram as a table. Compare it with the one class per state in the vending machine.' },
    { title: 'inventory-hub/src/database/entities/inventory-item.entity.ts', text: REAL_FILES['inventory-hub/src/database/entities/inventory-item.entity.ts'], note: 'The numbers guard themselves.' },
  ],
  ideas: [
    { name: 'Single Responsibility', where: 'Process, calculation, storage and rules are four files. Each one has its own reason to change.', link: { path: '/solid', id: 'S' } },
    { name: 'State (as a table)', where: '`ALLOWED` says which action is possible in which status.', link: { path: '/design-patterns', id: 'state' } },
    { name: 'Dependency Injection', where: 'Nobody writes `new StockKeeper()`. NestJS passes it into the constructor.', link: { path: '/solid', id: 'D' } },
    { name: 'YAGNI', where: 'There is one planner, so there is no `IPlanner` interface. It will come with the second planner.', link: { path: '/solid', id: 'YAGNI' } },
  ],
  decisions: [
    { question: 'Why is the planner its own class?', chosen: 'Calculation without a database', instead: 'SQL that does everything', why: 'The difficult part can be tested with simple lists: no region, one storage empty, not enough …' },
    { question: 'Why does `Order` check the status?', chosen: '`order.assertCan()`', instead: 'An `if` in each controller', why: 'There are four buttons, a worker and a saga. One forgotten `if` and a cancelled order gets shipped.' },
    { question: 'Why a saga only sometimes?', chosen: 'One transaction when possible', instead: 'Always the complicated way', why: 'Most orders are filled in their own region. The simple way is faster and easier to understand.' },
  ],
  whatIf: [
    { change: 'Prefer storages with the oldest stock', answer: 'Another sort order in the planner. If both rules are needed, make the planner an interface with two classes.', touches: 'AllocationPlanner' },
    { change: 'A new status "on hold"', answer: 'Add it to the statuses and to the table `ALLOWED`. The buttons follow by themselves.', touches: 'Order' },
    { change: 'Ship half of the order now', answer: 'The rule "all or nothing" changes, and that rule is everywhere: order, saga, screen. Talk about it before you write code.', touches: 'Almost everything' },
  ],
  mistakes: [
    'Reading the stock, calculating in the browser and sending back the new number. Two people then overwrite each other.',
    'Locking rows in a random order. Two orders can then wait for each other forever (a deadlock).',
    'Putting everything into one `OrderService` with 900 lines.',
  ],
};
