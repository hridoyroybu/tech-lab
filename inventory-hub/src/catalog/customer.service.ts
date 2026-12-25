import { Injectable } from '@nestjs/common';
import { ILike, In, type EntityManager } from 'typeorm';
import { ConflictError, NotFoundError } from '../common/errors';
import { likePattern } from '../common/sql';
import { DatabaseService } from '../database/database.service';
import { Customer, Order } from '../database/entities';
import { CustomerQuery, SaveCustomerDto } from './catalog.dto';

@Injectable()
export class CustomerService {
  constructor(private readonly databases: DatabaseService) {}

  async search(query: CustomerQuery) {
    const [customers, total] = await (await this.customers()).findAndCount({
      where: query.q ? { name: ILike(likePattern(query.q)) } : {},
      order: { name: 'ASC', customerId: 'ASC' },
      take: query.limit,
      skip: query.offset,
    });
    const orders = await this.countOrders(customers.map(c => c.customerId));
    return { total, items: customers.map(c => ({ ...c, orderCount: orders.get(c.customerId) ?? 0 })) };
  }

  /**
   * Runs the work while nobody can delete this customer. Orders are in other
   * databases, where a foreign key can't protect them, so we hold a light lock
   * on the customer instead. Other orders for the same customer don't wait.
   */
  whileExists<T>(customerId: string, work: (customer: Customer) => Promise<T>): Promise<T> {
    return this.databases.writeCatalog(async em => work(await this.lock(em, customerId, 'for_key_share')));
  }

  async create(dto: SaveCustomerDto): Promise<Customer> {
    const customers = await this.customers();
    const [{ id }] = await customers.query(`SELECT nextval('customer_seq') AS id`) as { id: string }[];
    const customer = customers.create({ ...this.fields(dto), customerId: `C-${id}` });
    await customers.insert(customer);
    return customer;
  }

  async update(customerId: string, dto: SaveCustomerDto): Promise<Customer> {
    return this.databases.writeCatalog(async em => {
      const customer = await this.lock(em, customerId, 'for_no_key_update');
      if (dto.version !== undefined && dto.version !== customer.version) {
        throw new ConflictError('Someone else changed this customer. Reload and try again.', 'CHANGED_MEANWHILE');
      }
      return em.save(Object.assign(customer, this.fields(dto)));
    });
  }

  async remove(customerId: string): Promise<void> {
    await this.databases.writeCatalog(async em => {
      const customer = await this.lock(em, customerId, 'pessimistic_write');
      const used = await this.databases.requireAll(shard => shard.existsBy(Order, { customerId }));
      if (used.some(Boolean)) throw new ConflictError(`${customer.name} has orders, so this customer cannot be deleted.`);
      await em.delete(Customer, { customerId });
    });
  }

  private async lock(em: EntityManager, customerId: string, mode: 'for_key_share' | 'for_no_key_update' | 'pessimistic_write'): Promise<Customer> {
    const customer = await em.findOne(Customer, { where: { customerId }, lock: { mode } });
    if (!customer) throw new NotFoundError(`Customer ${customerId}`);
    return customer;
  }

  private async countOrders(ids: string[]): Promise<Map<string, number>> {
    const totals = new Map<string, number>();
    if (!ids.length) return totals;
    const { results } = await this.databases.readAll(em => em.createQueryBuilder(Order, 'o')
      .select('o.customer_id', 'id').addSelect('COUNT(*)', 'n')
      .where({ customerId: In(ids) }).groupBy('o.customer_id').getRawMany<{ id: string; n: string }>());
    for (const row of results.flatMap(r => r.value)) totals.set(row.id, (totals.get(row.id) ?? 0) + Number(row.n));
    return totals;
  }

  private fields(dto: SaveCustomerDto) {
    return { name: dto.name, email: dto.email, segment: dto.segment, city: dto.city };
  }

  private async customers() { return (await this.databases.catalog()).getRepository(Customer); }
}
