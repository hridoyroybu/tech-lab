/**
 * Tests can only reach this computer. A test that forgets to replace AWS fails
 * here, before anything is sent, so tests can never create items or cost money.
 * The one exception is test/aws, which opens the way to DynamoDB for itself.
 */
import dns from 'node:dns';

const reachable = new Set(['localhost', '127.0.0.1', '::1']);
const lookup = dns.lookup as (...args: unknown[]) => void;

Object.assign(dns, {
  lookup(host: string, ...rest: unknown[]) {
    if (reachable.has(host)) return lookup(host, ...rest);
    const callback = rest[rest.length - 1] as (error: Error) => void;
    process.nextTick(callback, new Error(`Tests may not use the internet: ${host}`));
  },
});

export const allowHost = (host: string): void => { reachable.add(host); };
