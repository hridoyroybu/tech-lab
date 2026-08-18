import {
  Component, OnDestroy, OnInit, AfterViewChecked,
  ElementRef, ViewChild,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SocketService } from '../../../core/socket/socket.service';
import { AuthService } from '../../../core/auth/auth.service';


interface Thread {
  id: string;
  title: string;
  author: string;
  visibility: 'public' | 'private';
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

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy, AfterViewChecked {
  @ViewChild('chatMessages') chatEl!: ElementRef<HTMLElement>;

  threads: Thread[] = [];
  replies: Reply[] = [];
  newReplyIds = new Set<string>();
  unreadReplyCounts: Record<string, number> = {};

  activeThreadId: string | null = null;
  showNewThreadForm = false;
  newThreadTitle = '';
  newThreadVisibility: Thread['visibility'] = 'public';
  newThreadRecipient = '';
  replyContent = '';

  connected = false;
  userCount = 0;

  notification: string | null = null;

  private subs: Subscription[] = [];
  private shouldScroll = false;
  private notificationTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private socket: SocketService, private auth: AuthService) { }

  // ── Identity ──────────────────────────────────────────────────
  get myAuthor(): string {
    const u = this.auth.getUser();
    return u?.email ?? 'Anonymous';
  }

  get myInitial(): string {
    return this.myAuthor.charAt(0).toUpperCase();
  }

  isMe(author: string): boolean {
    return author.toLowerCase() === this.myAuthor.toLowerCase();
  }

  initial(author: string): string {
    return author.charAt(0).toUpperCase() || '?';
  }

  // ── Thread helpers ────────────────────────────────────────────
  get activeThread(): Thread | null {
    return this.threads.find(t => t.id === this.activeThreadId) ?? null;
  }

  get activeReplies(): Reply[] {
    return this.replies.filter(r => r.threadId === this.activeThreadId);
  }

  get activeRecipientLabel(): string | null {
    const thread = this.activeThread;
    if (!thread || thread.visibility !== 'private') return null;
    const currentUser = this.myAuthor.toLowerCase();
    return thread.participants.find(participant => participant.toLowerCase() !== currentUser) ?? null;
  }

  repliesFor(threadId: string): Reply[] {
    return this.replies.filter(r => r.threadId === threadId);
  }

  lastReplyFor(threadId: string): Reply | null {
    const list = this.repliesFor(threadId);
    return list.length ? list[list.length - 1] : null;
  }

  unreadCountFor(threadId: string): number {
    return this.unreadReplyCounts[threadId] ?? 0;
  }

  // ── Guards ────────────────────────────────────────────────────
  get canReply(): boolean {
    return this.replyContent.trim().length > 0 && !!this.activeThreadId && this.connected;
  }

  get canCreateThread(): boolean {
    const hasTitle = this.newThreadTitle.trim().length > 0;
    const hasRecipient = this.newThreadVisibility === 'public' || this.newThreadRecipient.trim().length > 0;
    const isNotSelf = this.newThreadVisibility === 'public' ||
      this.newThreadRecipient.trim().toLowerCase() !== this.myAuthor.toLowerCase();
    return hasTitle && hasRecipient && isNotSelf && this.connected;
  }

  // ── Lifecycle ─────────────────────────────────────────────────
  /**
   * Connects to the authenticated socket and wires up every realtime topic:
   * thread history snapshot, new threads, new replies (with a brief highlight
   * flag), live user count, and connect/disconnect lifecycle events.
   */
  ngOnInit(): void {
    const token = this.auth.getAccessToken();
    const idToken = this.auth.getIdToken();
    if (!token) return;
    this.socket.connect(token, idToken);

    this.subs.push(
      this.socket.on<{ threads: Thread[]; replies: Reply[] }>('thread:history')
        .subscribe(({ threads, replies }) => {
          this.threads = threads;
          this.replies = replies;
          if (this.activeThreadId) {
            this.markThreadSeen(this.activeThreadId);
          }
        }),

      this.socket.on<Thread>('thread:new').subscribe(thread => {
        this.threads = [...this.threads, thread];
        // Auto-open the thread the current user just created
        if (thread.author === this.myAuthor) {
          this.activeThreadId = thread.id;
          this.shouldScroll = true;
        }
      }),

      this.socket.on<Reply>('thread:reply').subscribe(reply => {
        this.replies = [...this.replies, reply];
        this.newReplyIds.add(reply.id);
        setTimeout(() => this.newReplyIds.delete(reply.id), 1500);
        if (reply.threadId === this.activeThreadId) {
          this.markThreadSeen(reply.threadId);
          this.shouldScroll = true;
        } else if (!this.isMe(reply.author)) {
          this.incrementUnread(reply.threadId);
        }
      }),

      this.socket.on<{ notification: string }>('thread:notify-all').subscribe(data => {
        this.notification = data.notification;
        this.scheduleNotificationDismiss();
      }),

      this.socket.on<number>('users:count').subscribe(count => {
        this.userCount = count;
      }),

      this.socket.on<void>('connect').subscribe(() => {
        this.connected = true;
        this.socket.emit('thread:request-history', null);
      }),

      this.socket.on<void>('disconnect').subscribe(() => {
        this.connected = false;
      }),
    );
  }

  /** Scrolls chat to the latest message after the DOM updates (only when flagged). */
  ngAfterViewChecked(): void {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  /** Tear down all socket subscriptions and close the connection. */
  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    this.socket.disconnect();
  }

  // ── Actions ───────────────────────────────────────────────────
  selectThread(id: string): void {
    this.activeThreadId = id;
    this.showNewThreadForm = false;
    this.markThreadSeen(id);
    this.shouldScroll = true;
  }

  openNewThread(): void {
    this.showNewThreadForm = true;
    this.newThreadTitle = '';
    this.newThreadVisibility = 'public';
    this.newThreadRecipient = '';
  }

  cancelNewThread(): void {
    this.showNewThreadForm = false;
    this.newThreadTitle = '';
    this.newThreadVisibility = 'public';
    this.newThreadRecipient = '';
  }

  createThread(): void {
    if (!this.canCreateThread) return;
    this.socket.emit('thread:create', {
      title: this.newThreadTitle.trim(),
      visibility: this.newThreadVisibility,
      recipient: this.newThreadVisibility === 'private' ? this.newThreadRecipient.trim().toLowerCase() : undefined,
    });
    this.newThreadTitle = '';
    this.newThreadVisibility = 'public';
    this.newThreadRecipient = '';
    this.showNewThreadForm = false;
  }

  sendReply(): void {
    if (!this.canReply) return;
    if (this.replyContent.startsWith('@all')) {
      this.socket.emit('thread:notify-all', {
        threadId: this.activeThreadId,
      });
    }

    this.socket.emit('thread:reply', {
      threadId: this.activeThreadId,
      content: this.replyContent.trim(),
    });

    this.replyContent = '';
  }

  /** Enter sends the reply; Shift+Enter keeps the default newline behaviour. */
  onEnterKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendReply();
    }
  }

  /** Defers the scroll one tick so it runs after Angular's layout pass settles. */
  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.chatEl?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  private incrementUnread(threadId: string): void {
    this.unreadReplyCounts = {
      ...this.unreadReplyCounts,
      [threadId]: this.unreadCountFor(threadId) + 1,
    };
  }

  private markThreadSeen(threadId: string): void {
    if (!this.unreadReplyCounts[threadId]) return;
    const { [threadId]: _seen, ...remaining } = this.unreadReplyCounts;
    this.unreadReplyCounts = remaining;
  }

  private scheduleNotificationDismiss(): void {
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    this.notificationTimer = setTimeout(() => {
      this.notification = null;
      this.notificationTimer = null;
    }, 4500);
  }
}
