import { Server, Socket } from 'socket.io';
import { JWTPayload } from 'jose';
import { verifyAccessToken, verifyIdToken } from '../auth/cognito';

type ThreadVisibility = 'public' | 'private';

interface SocketUser {
  sub: string;
  email: string;
}

interface Thread {
  id: string;
  title: string;
  author: string;
  visibility: ThreadVisibility;
  participants: string[];
  timestamp: string;
}

interface Reply {
  id: string;
  threadId: string;
  author: string;
  content: string;
  timestamp: string;
}

type AuthedSocket = Socket & {
  data: {
    user: SocketUser;
  };
};

const threads: Thread[] = [];
const replies: Reply[] = [];
const MAX_THREADS = 100;
const MAX_REPLIES = 1000;
const PUBLIC_ROOM = 'threads:public';

/**
 * Wire up the real-time threads/replies demo on the given Socket.IO server.
 * The connection is authenticated once, then socket rooms enforce who receives
 * public versus private thread events.
 */
export function registerPostHandlers(io: Server): void {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth['token'] as string | undefined;
    const idToken = socket.handshake.auth['idToken'] as string | undefined;
    if (!token) {
      next(new Error('Unauthorized'));
      return;
    }

    try {
      const accessPayload = await verifyAccessToken(token);
      const idPayload = idToken ? await verifyIdToken(idToken) : null;
      socket.data['user'] = resolveSocketUser(accessPayload, idPayload);
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const authedSocket = socket as AuthedSocket;
    const user = authedSocket.data.user;

    authedSocket.join(PUBLIC_ROOM);
    authedSocket.join(userRoom(user.email));
    emitUserCount(io);

    authedSocket.on('thread:request-history', () => {
      authedSocket.emit('thread:history', {
        threads: visibleThreadsFor(user.email),
        replies: visibleRepliesFor(user.email),
      });
    });

    authedSocket.on('thread:create', (data: unknown) => {
      if (!isThreadPayload(data)) return;

      const title = data.title.trim();
      const visibility = data.visibility ?? 'public';
      const recipient = data.recipient?.trim().toLowerCase();
      if (!title || title.length > 200) return;
      if (visibility === 'private' && !recipient) return;

      const participants = visibility === 'private'
        ? uniqueParticipants([user.email, recipient as string])
        : [];

      if (visibility === 'private' && participants.length !== 2) return;

      const thread: Thread = {
        id: crypto.randomUUID(),
        title,
        author: user.email,
        visibility,
        participants,
        timestamp: new Date().toISOString(),
      };

      threads.push(thread);
      pruneThreads();
      emitToThreadAudience(io, thread, 'thread:new', thread);
    });

    authedSocket.on('thread:reply', (data: unknown) => {
      if (!isReplyPayload(data)) return;

      const content = data.content.trim();
      const thread = threads.find(t => t.id === data.threadId);
      if (!thread || !canViewThread(user.email, thread)) return;
      if (!content || content.length > 1000) return;

      const reply: Reply = {
        id: crypto.randomUUID(),
        threadId: thread.id,
        author: user.email,
        content,
        timestamp: new Date().toISOString(),
      };

      replies.push(reply);
      pruneReplies();
      emitToThreadAudience(io, thread, 'thread:reply', reply);
    });

    authedSocket.on('thread:notify-all', (data: unknown) => {
      if (!isThreadNotifyPayload(data)) return;

      const thread = threads.find(t => t.id === data.threadId);
      if (!thread || !canViewThread(user.email, thread)) return;

      emitToThreadAudience(io, thread, 'thread:notify-all', {
        threadId: thread.id,
        notification: `${user.email} posted an announcement in ${thread.title}`,
      });
    });

    authedSocket.on('disconnect', () => {
      emitUserCount(io);
    });
  });
}

function emitUserCount(io: Server): void {
  io.emit('users:count', io.engine.clientsCount);
}

function resolveSocketUser(accessPayload: JWTPayload, idPayload: JWTPayload | null): SocketUser {
  const accessSub = String(accessPayload['sub'] ?? '');
  const idSub = String(idPayload?.['sub'] ?? '');
  if (idPayload && idSub !== accessSub) {
    throw new Error('Token subject mismatch');
  }

  const email = String(idPayload?.['email'] ?? accessPayload['email'] ?? accessPayload['username'] ?? accessSub)
    .trim()
    .toLowerCase();

  if (!accessSub || !email) {
    throw new Error('Token is missing user identity');
  }

  return { sub: accessSub, email };
}

function visibleThreadsFor(email: string): Thread[] {
  return threads.filter(thread => canViewThread(email, thread));
}

function visibleRepliesFor(email: string): Reply[] {
  const visibleThreadIds = new Set(visibleThreadsFor(email).map(thread => thread.id));
  return replies.filter(reply => visibleThreadIds.has(reply.threadId));
}

function canViewThread(email: string, thread: Thread): boolean {
  return thread.visibility === 'public' || thread.participants.includes(email);
}

function emitToThreadAudience<T>(io: Server, thread: Thread, event: string, payload: T): void {
  if (thread.visibility === 'public') {
    io.to(PUBLIC_ROOM).emit(event, payload);
    return;
  }

  thread.participants.forEach(participant => {
    io.to(userRoom(participant)).emit(event, payload);
  });
}

function uniqueParticipants(participants: string[]): string[] {
  return Array.from(new Set(participants.map(p => p.trim().toLowerCase()).filter(Boolean)));
}

function userRoom(email: string): string {
  return `user:${email}`;
}

function pruneThreads(): void {
  while (threads.length > MAX_THREADS) {
    const removed = threads.shift();
    if (!removed) continue;
    for (let i = replies.length - 1; i >= 0; i -= 1) {
      if (replies[i]?.threadId === removed.id) {
        replies.splice(i, 1);
      }
    }
  }
}

function pruneReplies(): void {
  while (replies.length > MAX_REPLIES) {
    replies.shift();
  }
}

function isThreadPayload(data: unknown): data is {
  title: string;
  visibility?: ThreadVisibility;
  recipient?: string;
} {
  if (typeof data !== 'object' || data === null) return false;
  const payload = data as Record<string, unknown>;
  const visibility = payload['visibility'];
  return (
    typeof payload['title'] === 'string' &&
    (visibility === undefined || visibility === 'public' || visibility === 'private') &&
    (payload['recipient'] === undefined || typeof payload['recipient'] === 'string')
  );
}

function isReplyPayload(data: unknown): data is { threadId: string; content: string } {
  return (
    typeof data === 'object' && data !== null &&
    typeof (data as Record<string, unknown>)['threadId'] === 'string' &&
    typeof (data as Record<string, unknown>)['content'] === 'string'
  );
}

function isThreadNotifyPayload(data: unknown): data is { threadId: string } {
  return (
    typeof data === 'object' && data !== null &&
    typeof (data as Record<string, unknown>)['threadId'] === 'string'
  );
}
