# Inventory Hub

An inventory system as its own microservice (`inventory-hub/`, NestJS + TypeORM), with the page `/inventory-hub`.
It replaced the PostgreSQL lab that lived inside the backend. For learning, on your own machine only.

## Start and stop

| What | Command |
|---|---|
| Start | `docker compose --profile inventory up -d --build` |
| Stop, keep the data | `docker compose --profile inventory stop` (also stops the backend and dataflow-hub) |
| Stop only Inventory Hub | `make inventory-down`, or name its services after `stop` |
| Page | `npm start` in `frontend/`, then http://localhost:4200/inventory-hub |

Running: about 600 MB RAM. Stopped: nothing. Disk: about 1.5 GB with the biggest sample. Nothing starts by itself.

**Become an admin.** Copy `inventory-hub/.env.example` to `inventory-hub/.env`, put in the email you log in with,
then run `docker compose --profile inventory up -d inventory-hub`. Everyone else can only look.

## How it fits together

```
browser → gateway (backend :3000) → HAProxy (:3400) → inventory-hub ×2 ─┬─ Redis cache
                                                                        ├─ catalog: regions, products, customers
                        worker: sample data, unfinished orders ─────────┼─ shard 0 + read copy: Dhaka, Sylhet
                                                                        └─ shard 1 + read copy: Chattogram, Khulna
```

The folders in `inventory-hub/src`:

| Folder | Job |
|---|---|
| `common/` | Errors, input rules, gateway signature, admin check, paging |
| `database/` | Entities (the rules live here), migrations, connections, which shard has what |
| `catalog/` `storages/` `stock/` `orders/` `shipments/` | One folder per topic: controller → service → entity |
| `orders/saga-*.ts` | One order that needs stock from two databases |
| `dashboard/` | Numbers of all shards added up, warnings in plain words |
| `samples/` `worker/` | Sample data, and finishing interrupted orders |
| `monitoring/` | What the Monitoring tab shows |

A good reading order: `database/entities/order.entity.ts` → `stock/allocation-planner.ts` → `stock/stock-keeper.ts`
→ `orders/order-workflow.ts` → `orders/saga-runner.ts`. The tab **How it works** explains each idea.

## Choices worth knowing

- **Stock changes refuse when a database is down; lists and the dashboard keep answering** (and say what is missing or old).
- **Reads go to the read copies.** For 5 seconds after you change something, your reads go to the main database.
- **TypeORM does nearly everything.** Plain SQL is used where it is clearer or much faster: report views, the stock upsert, the sample import, monitoring.
- **Every order id starts with its region**, so finding its database needs no lookup.
- **A foreign key can't reach another database.** So a delivery holds a light lock on its product, and a new order on its
  customer, until the change is saved. That stops someone archiving or deleting it at that moment.

## Tests

| Layer | What it proves | Command | Tests |
|---|---|---|---:|
| Unit | Rules: statuses, stock, who gets scarce units, paging, signature | `npm run test:unit` in `inventory-hub/` | 31 |
| Integration | Real databases: no overselling, interrupted orders finish, changes at the same moment, search, dashboard | `npm run test:integration` | 30 |
| API | Every endpoint: input checks, rights, errors | `npm run test:functional` | 35 |
| Gateway | The email can't be faked | `npm test` in `backend/` | 5 |
| Page, unit | Requests, texts | `npx jest inventory-hub` in `frontend/` | 6 |
| Page, browser | What the user sees and what is sent (fake backend) | `npm run test:ui` in `frontend/` | 23 |
| Drill | Shard, API copy and cache turned off for real | `npm run drill` in `inventory-hub/` | 7 steps |
| End-to-end | Everything together, with your real login | `npm run e2e` in `frontend/` | 4 journeys |

`npm run test:inventory` in the repo root runs the first three and the browser tests. Tests use databases of their own
(`inventory_test`), never your data. The drill and the end-to-end tests use the running system; the drill changes no
data, and the end-to-end order removes itself.

## When something is wrong

| You see | Do this |
|---|---|
| "Inventory Hub is not running" | Start it (see above) |
| "View only" although you are the admin | Check `inventory-hub/.env`, then run the `up -d inventory-hub` command again |
| Monitoring: "Copy stopped following" | The copy was off too long. Stop it, remove only its volume (`tech-lab_inventory_shard0_copy_data` or `…shard1_copy_data`), start it: it copies everything again |
| An order stays in "processing" | Its other shard is off. It finishes by itself about a minute after the shard is back |

Load balancer status page: http://localhost:8405
