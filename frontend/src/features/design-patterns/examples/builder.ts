export interface Query { sql: string; values: unknown[] }

export class SelectBuilder {
  private readonly conditions: string[] = [];
  private readonly values: unknown[] = [];
  private order = '';
  private max = 50;

  constructor(private readonly table: string) {}

  where(column: string, operator: '=' | '>' | '<', value: unknown): this {
    this.values.push(value);                              // the value never goes into the text
    this.conditions.push(`${column} ${operator} $${this.values.length}`);
    return this;                                          // "this" makes the chain possible
  }
  newestFirst(): this { this.order = ' ORDER BY created_at DESC'; return this; }
  limit(n: number): this { this.max = n; return this; }

  build(): Query {
    if (this.max > 500) throw new Error('Not more than 500 rows');   // checked once, at the end
    const where = this.conditions.length ? ` WHERE ${this.conditions.join(' AND ')}` : '';
    return { sql: `SELECT * FROM ${this.table}${where}${this.order} LIMIT ${this.max}`, values: [...this.values] };
  }
}
