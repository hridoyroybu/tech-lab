import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createPsp } = require('../../../mock-psp/server.js') as { createPsp: () => Server & { closeHanging(): void } };

export type PspMode = 'ok' | 'decline' | 'slow' | 'timeout_after_charge' | 'error_after_charge' | 'error_before_charge';

/** The real mock-psp (our fake payment company), running inside the test. */
export class FakePsp {
  private constructor(private readonly server: ReturnType<typeof createPsp>, readonly url: string) {}

  static async start(): Promise<FakePsp> {
    const server = createPsp();
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    return new FakePsp(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  }

  async stop(): Promise<void> {
    this.server.closeHanging();
    this.server.closeAllConnections();
    await new Promise(r => this.server.close(r));
  }

  /** Decides how it behaves from now on. Returns the HTTP status. */
  async behave(mode: PspMode | string): Promise<number> {
    const body = JSON.stringify({ mode });
    return (await fetch(`${this.url}/admin/mode`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body })).status;
  }

  /** How many cards were really charged, and for how much in total. */
  async charged(): Promise<{ count: number; sum: number }> {
    const stats = await (await fetch(`${this.url}/admin/stats`)).json() as { succeeded_count: number; succeeded_sum: number };
    return { count: stats.succeeded_count, sum: stats.succeeded_sum };
  }
}
