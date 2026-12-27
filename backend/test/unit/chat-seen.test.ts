// Read receipts ("seen") in the WebSockets chat, over real socket connections.
// The login is replaced in this file only: nothing in src/ accepts a socket without a token.
import '../support/fake-env';
import { SocketClient } from '../support/socket-client';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { Server } from 'socket.io';
import { registerPostHandlers, registerThreadEvents } from '../../src/sockets/posts.socket';

interface Seen { threadId: string; replyIds: string[]; reader: string }
interface Reply { id: string; content: string; seenBy: { reader: string }[] }
interface Thread { id: string; title: string }

async function start(register: (io: Server) => void) {
  const server = http.createServer();
  const io = new Server(server);
  register(io);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  return { io, port: (server.address() as AddressInfo).port };
}

describe('chat: seen and unseen', () => {
  let io: Server, alice: SocketClient, bob: SocketClient, carol: SocketClient;

  before(async () => {
    const chat = await start(io => {
      io.use((socket, next) => {
        const email = String(socket.handshake.auth['email']);
        socket.data['user'] = { sub: email, email };
        next();
      });
      registerThreadEvents(io);
    });
    io = chat.io;
    [alice, bob, carol] = await Promise.all(
      ['alice@t.test', 'bob@t.test', 'carol@t.test'].map(email => SocketClient.open(chat.port, { email })),
    ) as [SocketClient, SocketClient, SocketClient];
  });
  after(async () => {
    [alice, bob, carol].forEach(c => c?.close());
    await io.close();
  });

  async function createThread(title: string, options: object): Promise<string> {
    alice.emit('thread:create', { title, ...options });
    return (await alice.waitFor<Thread>('thread:new', t => t.title === title)).id;
  }
  async function aliceSays(threadId: string, content: string): Promise<Reply> {
    alice.emit('thread:reply', { threadId, content });
    return alice.waitFor<Reply>('thread:reply', r => r.content === content);
  }
  /** One user's messages are handled in order, so this also waits for everything sent before it. */
  async function historyOf(who: SocketClient): Promise<Reply[]> {
    const already = who.all('thread:history').length;
    who.emit('thread:request-history', null);
    return (await who.waitFor<{ replies: Reply[] }>('thread:history', () => true, already)).replies;
  }
  const readersOf = async (reply: Reply, askedBy: SocketClient) =>
    (await historyOf(askedBy)).find(r => r.id === reply.id)?.seenBy.map(s => s.reader);

  it('private: a message is unseen until the receiver has it on screen, then only the sender is told', async () => {
    const threadId = await createThread('private', { visibility: 'private', recipient: 'bob@t.test' });
    const first = await aliceSays(threadId, 'p1');
    const second = await aliceSays(threadId, 'p2');
    assert.deepEqual(first.seenBy, []);

    bob.emit('thread:seen', { threadId, lastReplyId: first.id });
    const seen = await alice.waitFor<Seen>('thread:seen', s => s.threadId === threadId);

    assert.deepEqual([seen.replyIds, seen.reader], [[first.id], 'bob@t.test'], 'the second message stays unseen');
    assert.equal(bob.all('thread:seen').length, 0);

    bob.emit('thread:seen', { threadId, lastReplyId: second.id });
    bob.emit('thread:seen', { threadId, lastReplyId: second.id });
    await historyOf(bob);
    await historyOf(alice);
    const told = alice.all<Seen>('thread:seen').filter(s => s.threadId === threadId);
    assert.deepEqual(told.map(s => s.replyIds), [[first.id], [second.id]], 'saying it twice tells the sender once');
  });

  it('private: outsiders and the sender cannot mark a message as seen', async () => {
    const threadId = await createThread('outsider', { visibility: 'private', recipient: 'bob@t.test' });
    const reply = await aliceSays(threadId, 'secret');

    carol.emit('thread:seen', { threadId, lastReplyId: reply.id });
    alice.emit('thread:seen', { threadId, lastReplyId: reply.id });
    carol.emit('thread:seen', { threadId: 1 });
    await historyOf(carol);

    assert.deepEqual(await readersOf(reply, alice), []);
  });

  it('general: every reader is counted, but only the writer sees who', async () => {
    const threadId = await createThread('general', { visibility: 'public' });
    const reply = await aliceSays(threadId, 'hello all');

    for (const reader of [bob, carol]) {
      reader.emit('thread:seen', { threadId, lastReplyId: reply.id });
      await historyOf(reader);
    }

    assert.deepEqual(await readersOf(reply, alice), ['bob@t.test', 'carol@t.test']);
    assert.deepEqual(await readersOf(reply, bob), []);
  });

  it('the real login refuses a connection without a token', async () => {
    const real = await start(registerPostHandlers);
    try {
      await assert.rejects(SocketClient.open(real.port, { email: 'alice@t.test' }), /Unauthorized/);
    } finally {
      await real.io.close();
    }
  });
});
