/**
 * Read receipts ("seen") in the WebSockets chat, over real socket connections.
 * Test wiring only: identity is set directly here because the real auth step
 * needs Cognito tokens. Nothing in src/ accepts unauthenticated sockets.
 */
import './support/fake-env'; // first: src/config.ts reads it
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { registerPostHandlers, registerThreadEvents } from '../src/sockets/posts.socket';

interface Seen { threadId: string; replyIds: string[]; reader: string; seenAt: string }
interface Reply { id: string; author: string; content: string; seenBy: { reader: string }[] }
interface Thread { id: string; title: string }

/** Small Socket.IO client on Node's built-in WebSocket (avoids a new dependency). */
class Client {
  readonly received: { event: string; data: any }[] = [];
  private constructor(private ws: WebSocket) {}

  static open(port: number, auth: Record<string, string>): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
      const client = new Client(ws);
      ws.onmessage = ({ data }) => {
        const msg = String(data);
        if (msg.startsWith('0')) ws.send('40' + JSON.stringify(auth));
        else if (msg.startsWith('40')) resolve(client);
        else if (msg.startsWith('44')) { ws.close(); reject(new Error(msg.slice(2))); }
        else if (msg === '2') ws.send('3');
        else if (msg.startsWith('42')) {
          const [event, payload] = JSON.parse(msg.slice(2));
          client.received.push({ event, data: payload });
        }
      };
      ws.onerror = () => reject(new Error('socket error'));
    });
  }

  emit(event: string, data: unknown): void { this.ws.send('42' + JSON.stringify([event, data])); }
  close(): void { this.ws.close(); }
  all<T>(event: string): T[] { return this.received.filter(r => r.event === event).map(r => r.data as T); }

  async waitFor<T>(event: string, match: (d: T) => boolean = () => true): Promise<T> {
    for (let i = 0; i < 200; i += 1) {
      const hit = this.all<T>(event).find(match);
      if (hit) return hit;
      await new Promise(r => setTimeout(r, 10));
    }
    throw new Error(`timed out waiting for ${event}`);
  }

  /** The server handles one socket's messages in order, so this flushes earlier emits. */
  async history(): Promise<{ replies: Reply[] }> {
    const before = this.all('thread:history').length;
    this.emit('thread:request-history', null);
    for (let i = 0; i < 200; i += 1) {
      const all = this.all<{ replies: Reply[] }>('thread:history');
      if (all.length > before) return all[all.length - 1]!;
      await new Promise(r => setTimeout(r, 10));
    }
    throw new Error('timed out waiting for history');
  }
}

let server: http.Server;
let io: Server;
let port: number;
let alice: Client, bob: Client, carol: Client;

before(async () => {
  server = http.createServer();
  io = new Server(server);
  io.use((socket, next) => {
    const email = String(socket.handshake.auth['email']);
    socket.data['user'] = { sub: email, email };
    next();
  });
  registerThreadEvents(io);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
  [alice, bob, carol] = await Promise.all(
    ['alice@t.test', 'bob@t.test', 'carol@t.test'].map(email => Client.open(port, { email })),
  ) as [Client, Client, Client];
});

after(async () => {
  [alice, bob, carol].forEach(c => c?.close());
  await io.close();
});

async function createThread(title: string, extra: object): Promise<string> {
  alice.emit('thread:create', { title, ...extra });
  return (await alice.waitFor<Thread>('thread:new', t => t.title === title)).id;
}

async function say(who: Client, threadId: string, content: string): Promise<Reply> {
  who.emit('thread:reply', { threadId, content });
  return who.waitFor<Reply>('thread:reply', r => r.content === content);
}

test('private: unseen until the receiver reports it, then only the sender is told', async () => {
  const threadId = await createThread('private', { visibility: 'private', recipient: 'bob@t.test' });
  const first = await say(alice, threadId, 'p1');
  const second = await say(alice, threadId, 'p2');
  assert.deepEqual(first.seenBy, []);

  // Bob has only p1 on screen: p2 must stay unseen.
  bob.emit('thread:seen', { threadId, lastReplyId: first.id });
  const seen = await alice.waitFor<Seen>('thread:seen', s => s.threadId === threadId);
  assert.deepEqual(seen.replyIds, [first.id]);
  assert.equal(seen.reader, 'bob@t.test');

  // Reporting p2 only announces p2; repeating it announces nothing.
  bob.emit('thread:seen', { threadId, lastReplyId: second.id });
  bob.emit('thread:seen', { threadId, lastReplyId: second.id });
  await bob.history();
  await alice.history();
  const events = alice.all<Seen>('thread:seen').filter(s => s.threadId === threadId);
  assert.deepEqual(events.map(e => e.replyIds), [[first.id], [second.id]]);
  assert.equal(bob.all('thread:seen').length, 0);
});

test('private: an outsider and the sender cannot mark messages as seen', async () => {
  const threadId = await createThread('outsider', { visibility: 'private', recipient: 'bob@t.test' });
  const reply = await say(alice, threadId, 'secret');
  carol.emit('thread:seen', { threadId, lastReplyId: reply.id });
  alice.emit('thread:seen', { threadId, lastReplyId: reply.id });
  carol.emit('thread:seen', { threadId: 1 });
  await carol.history();
  const mine = (await alice.history()).replies.find(r => r.id === reply.id);
  assert.deepEqual(mine?.seenBy, []);
});

test('general: counts each reader, and history shows receipts only to the author', async () => {
  const threadId = await createThread('general', { visibility: 'public' });
  const reply = await say(alice, threadId, 'hello all');
  for (const reader of [bob, carol]) {
    reader.emit('thread:seen', { threadId, lastReplyId: reply.id });
    await reader.history();
  }
  const forAlice = (await alice.history()).replies.find(r => r.id === reply.id);
  assert.deepEqual(forAlice?.seenBy.map(s => s.reader), ['bob@t.test', 'carol@t.test']);
  const forBob = (await bob.history()).replies.find(r => r.id === reply.id);
  assert.deepEqual(forBob?.seenBy, []);
});

test('the real handler still refuses a socket without a token', async () => {
  const realServer = http.createServer();
  const realIo = new Server(realServer);
  registerPostHandlers(realIo);
  await new Promise<void>(r => realServer.listen(0, '127.0.0.1', r));
  try {
    await assert.rejects(
      Client.open((realServer.address() as AddressInfo).port, { email: 'alice@t.test' }),
      /Unauthorized/,
    );
  } finally {
    await realIo.close();
  }
});
