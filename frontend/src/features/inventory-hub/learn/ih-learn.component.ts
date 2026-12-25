import { Component } from '@angular/core';

interface Topic { title: string; problem: string; solution: string; here: string; file: string }

/** What each system-design idea solves, in plain words, and where to find it in the code. */
@Component({
  selector: 'app-ih-learn',
  standalone: true,
  styleUrls: ['../shared/ih.scss'],
  styles: [`
    .topics { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
    .topics .card { margin: 0; }
    dl { display: grid; gap: 8px; margin: 0; font-size: 0.87rem; line-height: 1.5; }
    dt { color: #5b6678; font-size: 0.75rem; font-weight: 700; }
    dd { margin: 0; }
    ol { display: grid; gap: 10px; margin: 0; padding-left: 20px; font-size: 0.88rem; line-height: 1.55; }
    pre.map { max-height: none; }
  `],
  template: `
    <section class="card">
      <h3>The path of one request</h3>
      <pre class="map">{{ map }}</pre>
    </section>
    <section class="card">
      <h3>Try these and watch the Monitoring tab</h3>
      <ol>
        <li><strong>One order, two databases.</strong> Create a Dhaka order for more units than Dhaka and Sylhet have, then press Allocate. “What just happened” shows each step in each shard.</li>
        <li><strong>Turn a shard off.</strong> <code>docker compose --profile inventory stop inventory-shard-1</code><br>
          Lists keep working from the read copy. Dhaka orders still work. Changes in Chattogram get a clear error instead of wrong data.</li>
        <li><strong>Bring it back.</strong> <code>docker compose --profile inventory start inventory-shard-1</code><br>
          Orders that were stuck in “processing” finish by themselves within about a minute.</li>
        <li><strong>Turn the cache off.</strong> <code>docker compose --profile inventory stop inventory-cache</code><br>
          Everything still works, the dashboard is just slower. The request list stays empty, because it lives in the cache.</li>
      </ol>
    </section>
    <div class="topics">
      @for (t of topics; track t.title) {
        <section class="card">
          <h3>{{ t.title }}</h3>
          <dl>
            <div><dt>Problem</dt><dd>{{ t.problem }}</dd></div>
            <div><dt>Solution</dt><dd>{{ t.solution }}</dd></div>
            <div><dt>In this app</dt><dd>{{ t.here }}</dd></div>
            <div><dt>Code</dt><dd><code>{{ t.file }}</code></dd></div>
          </dl>
        </section>
      }
    </div>
  `,
})
export class InventoryLearnComponent {
  readonly map = `browser
  → gateway (backend :3000)        checks your login, limits how often you ask, signs the request
  → load balancer (HAProxy :3400)  picks one of two identical API copies
  → inventory-hub                  checks the signature, your rights and your input
       ├─ cache (Redis)            has the answer already? done
       ├─ catalog database         regions, products, customers
       ├─ shard 0 + read copy      orders and stock of Dhaka and Sylhet
       └─ shard 1 + read copy      orders and stock of Chattogram and Khulna

  worker                           loads sample data, finishes interrupted orders`;

  readonly topics: Topic[] = [
    {
      title: 'Sharding', problem: 'One database can only grow so far. At some point every query waits for the same machine.',
      solution: 'Split the rows over several databases with a simple rule, so each has less to do.',
      here: 'The rule is the region. The order id starts with it (CTG-ORD-1042), so the program knows the shard without asking anyone. The price: a question about all regions must ask every shard and merge the answers.',
      file: 'src/database/shard-router.ts',
    },
    {
      title: 'Saga: one change in two databases', problem: 'A transaction works inside one database. If stock comes from both shards, one could succeed and the other fail.',
      solution: 'Do small steps, write down what is planned, and have an “undo” step for each. If something stops halfway, a worker reads the notes and continues.',
      here: 'Allocating across shards: reserve at home, reserve elsewhere, then confirm, or give everything back. Every step can safely run twice.',
      file: 'src/orders/saga-runner.ts',
    },
    {
      title: 'Locks: never sell the same unit twice', problem: 'Two people press Allocate for the last 5 units at the same moment.',
      solution: 'Lock the stock rows first. The second request waits, then sees the new number.',
      here: 'Rows are always locked in the same order (SKU, then storage). Otherwise two requests could each hold what the other one needs and wait forever (a deadlock). A delivery locks its storage only lightly (FOR NO KEY UPDATE) for the same reason.',
      file: 'src/stock/stock-keeper.ts',
    },
    {
      title: 'Read copies', problem: 'Most traffic is reading. It slows down the database that must also save changes.',
      solution: 'PostgreSQL streams each change to a copy that answers the reads.',
      here: 'The copy can be a moment behind. So for 5 seconds after you change something, your own reads go to the primary: you always see your own change.',
      file: 'src/database/database.service.ts',
    },
    {
      title: 'Cache', problem: 'The dashboard adds up 100,000 orders. Doing that for every visitor is a waste.',
      solution: 'Keep the answer for a short time and give everyone the same one.',
      here: '10 seconds for the dashboard. If many ask at once, only one calculates. If a database is down, the last good answer is shown and marked as old.',
      file: 'src/cache/cache.service.ts',
    },
    {
      title: 'CAP: right or always available?', problem: 'When databases can’t reach each other you must choose: refuse, or answer with possibly old data.',
      solution: 'Choose per feature, not once for everything.',
      here: 'Changing stock: rather refuse than be wrong. Lists and dashboard: rather show slightly old data than nothing.',
      file: 'src/database/database.service.ts',
    },
    {
      title: 'Load balancer', problem: 'One copy of the program can crash or be too busy.',
      solution: 'Run several and put something in front that only sends requests to healthy ones.',
      here: 'HAProxy asks both copies every second “are you ready?”. This works because the copies remember nothing themselves; everything is in the databases.',
      file: 'haproxy/haproxy.cfg',
    },
    {
      title: 'Indexes and paging', problem: 'Finding 20 rows by reading 60,000 is slow.',
      solution: 'An index is like the one at the back of a book: jump straight to the right page.',
      here: 'Each index in the migration says which screen needs it. “Next page” continues after the last row you saw, so page 500 is as fast as page 1.',
      file: 'src/database/migrations/2-shard-initial.ts',
    },
    {
      title: 'Idempotency: safe to repeat', problem: 'You press Create, the connection drops, you press again. One order or two?',
      solution: 'The page sends a unique key with the order. The same key always gives the same order.',
      here: 'A unique index guards it, so it even works when both requests arrive together.',
      file: 'src/orders/order.service.ts',
    },
    {
      title: 'Classes with one job', problem: 'When rules, SQL and HTTP are mixed in one file, every change is risky.',
      solution: 'Each class does one thing, and gets what it needs through its constructor.',
      here: 'Controller (HTTP) → service (steps) → entity (rules). “Can this order be shipped?” is answered in exactly one place: the Order class.',
      file: 'src/database/entities/order.entity.ts',
    },
  ];
}
