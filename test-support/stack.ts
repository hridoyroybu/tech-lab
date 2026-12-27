/**
 * Addresses of the throwaway PostgreSQL and Redis (docker-compose.test.yml),
 * shared by the integration tests of all services. Each service uses its own
 * databases and its own Redis number, so their tests cannot disturb each other.
 */
import net from 'node:net';

const PG = process.env['TEST_PG_URL'] ?? 'postgresql://test:test@127.0.0.1:55432';
const REDIS = process.env['TEST_REDIS_URL'] ?? 'redis://127.0.0.1:56379';

export const pgUrl = (database: string): string => `${PG}/${database}`;

const REDIS_NUMBER = { backend: 0, 'dataflow-hub': 1, 'scale-hub': 2, 'inventory-hub': 3 } as const;
export const redisUrl = (service: keyof typeof REDIS_NUMBER): string => `${REDIS}/${REDIS_NUMBER[service]}`;

/** Stops with a helpful message instead of a long list of connection errors. */
export async function requireStack(): Promise<void> {
  const up = await Promise.all([PG, REDIS].map(isListening));
  if (!up.every(Boolean)) {
    throw new Error('The test databases are not running. Use "npm run test:integration" in the main folder, or start them with "npm run stack:up".');
  }
}

function isListening(address: string): Promise<boolean> {
  const { hostname, port } = new URL(address);
  return new Promise(resolve => {
    const socket = net.connect(Number(port), hostname);
    const done = (ok: boolean) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(2000, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

interface PgClient { connect(): Promise<unknown>; query(sql: string): Promise<unknown>; end(): Promise<void> }

/** Creates empty databases with these names; what was in them before is thrown away. Pass the service's own pg Client. */
export async function freshDatabases(Client: new (options: { connectionString: string }) => PgClient, ...names: string[]): Promise<void> {
  await requireStack();
  const client = new Client({ connectionString: pgUrl('postgres') });
  await client.connect();
  try {
    for (const name of names) {
      await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await client.query(`CREATE DATABASE ${name}`);
    }
  } finally {
    await client.end();
  }
}
