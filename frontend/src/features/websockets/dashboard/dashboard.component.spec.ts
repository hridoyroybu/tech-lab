import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { SocketService } from '../../../core/socket/socket.service';
import { DashboardComponent } from './dashboard.component';

const ME = 'me@t.test';
const BOB = 'bob@t.test';

describe('WebSockets chat: seen / unseen', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let events: Record<string, Subject<unknown>>;
  let emit: jest.Mock;
  let visibility: DocumentVisibilityState;

  const fire = (event: string, data?: unknown) => { events[event].next(data); fixture.detectChanges(); };
  const status = () => fixture.nativeElement.querySelector('.msg-status')?.textContent.replace(/\s+/g, ' ').trim();
  const seenEmits = () => emit.mock.calls.filter(([event]) => event === 'thread:seen').map(([, data]) => data);
  const reply = (id: string, author: string) =>
    ({ id, threadId: 't1', author, content: id, timestamp: '2026-01-01T10:00:00Z', seenBy: [] });

  function setup(kind: 'private' | 'public') {
    fire('connect');
    fire('thread:history', {
      threads: [{ id: 't1', title: 'T', author: ME, visibility: kind, participants: kind === 'private' ? [ME, BOB] : [], timestamp: '2026-01-01T10:00:00Z' }],
      replies: [],
    });
    fixture.componentInstance.selectThread('t1');
    fixture.detectChanges();
  }

  beforeEach(() => {
    visibility = 'visible';
    jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    events = {};
    emit = jest.fn();
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        { provide: SocketService, useValue: { connect: jest.fn(), disconnect: jest.fn(), emit, on: (e: string) => (events[e] ??= new Subject()) } },
        { provide: AuthService, useValue: { getUser: () => ({ email: ME }), getAccessToken: () => 'x', getIdToken: () => 'y' } },
      ],
    });
    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
  });

  afterEach(() => { fixture.destroy(); jest.restoreAllMocks(); });

  it('my private message goes from Unseen to Seen', () => {
    setup('private');
    fire('thread:reply', reply('r1', ME));
    expect(status()).toBe('✓ Unseen');
    fire('thread:seen', { threadId: 't1', replyIds: ['r1'], reader: BOB, seenAt: '2026-01-01T10:05:00Z' });
    expect(status()).toMatch(/^✓✓ Seen \d/);
  });

  it('a general thread shows how many people have seen it', () => {
    setup('public');
    fire('thread:reply', reply('r1', ME));
    for (const reader of [BOB, 'carol@t.test', BOB]) {
      fire('thread:seen', { threadId: 't1', replyIds: ['r1'], reader, seenAt: '2026-01-01T10:05:00Z' });
    }
    expect(status()).toBe('✓✓ Seen by 2');
  });

  it('reports a message as seen once, and shows no status on messages from others', () => {
    setup('private');
    fire('thread:reply', reply('r1', BOB));
    fixture.componentInstance.selectThread('t1');
    expect(seenEmits()).toEqual([{ threadId: 't1', lastReplyId: 'r1' }]);
    expect(status()).toBeUndefined();
  });

  it('does not report a message while the tab is in the background', () => {
    setup('private');
    visibility = 'hidden';
    fire('thread:reply', reply('r1', BOB));
    expect(seenEmits()).toEqual([]);
    expect(fixture.componentInstance.unreadCountFor('t1')).toBe(1);

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(seenEmits()).toEqual([{ threadId: 't1', lastReplyId: 'r1' }]);
    expect(fixture.componentInstance.unreadCountFor('t1')).toBe(0);
  });
});
