import {
  Component,
  OnDestroy,
  signal,
  computed,
  ChangeDetectorRef,
  NgZone,
  Input,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────
const TIMELINE_MS = 700;
const SPEED = 0.15; // simulated ms per real ms

const RESOURCES: { name: string; type: string; sizeKb: number }[] = [
  { name: 'index.html',   type: 'html',  sizeKb: 8   },
  { name: 'styles.css',   type: 'css',   sizeKb: 42  },
  { name: 'app.js',       type: 'js',    sizeKb: 180 },
  { name: 'vendor.js',    type: 'js',    sizeKb: 210 },
  { name: 'hero.jpg',     type: 'img',   sizeKb: 280 },
  { name: 'font.woff2',   type: 'font',  sizeKb: 26  },
  { name: 'api/data',     type: 'api',   sizeKb: 10  },
  { name: 'analytics.js', type: 'js',    sizeKb: 88  },
];

const DURATIONS = [60, 80, 300, 360, 240, 70, 180, 130];

const STALL_DURATION = 300; // simulated ms
const STALL_REAL_MS  = STALL_DURATION / SPEED; // = 2000 real ms

// Connection colors for HTTP/1.1 (6 connections)
const CONN_COLORS = [
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#f59e0b', // amber
  '#10b981', // emerald
  '#06b6d4', // cyan
];

// Resource-type colors for HTTP/2 & HTTP/3
const TYPE_COLORS: Record<string, string> = {
  html : '#f97316', // orange
  css  : '#a855f7', // purple
  js   : '#eab308', // yellow
  img  : '#22c55e', // green
  font : '#06b6d4', // cyan
  api  : '#ec4899', // pink
};

export type Protocol = 'http1' | 'http2' | 'http3';

export interface BarState {
  resourceIndex: number;
  connId: number;        // connection / stream id
  startMs: number;       // simulated ms when bar starts
  durationMs: number;
  progress: number;      // 0–1
  state: 'queued' | 'loading' | 'stalled' | 'done';
  stallMs: number;       // accumulated stall offset (sim ms)
}

interface ProtocolState {
  bars: BarState[];
  running: boolean;
  done: boolean;
  totalSimMs: number;       // last computed sim elapsed
  status: string;
  stallActive: boolean;
  // rAF bookkeeping
  rafId: number | null;
  startRealMs: number;
  totalPausedRealMs: number;
  stallRealStart: number;
}

function buildBars(proto: Protocol): BarState[] {
  if (proto === 'http1') {
    const MAX_CONN = 6;
    const SETUP    = 150; // per-connection setup cost (sim ms)
    const connNextFree: number[] = Array(MAX_CONN).fill(SETUP);
    return RESOURCES.map((_, i) => {
      const connId = i % MAX_CONN;
      const startMs = connNextFree[connId];
      const dur = DURATIONS[i];
      connNextFree[connId] = startMs + dur;
      return { resourceIndex: i, connId, startMs, durationMs: dur, progress: 0, state: 'queued', stallMs: 0 };
    });
  } else if (proto === 'http2') {
    return RESOURCES.map((_, i) => ({
      resourceIndex: i,
      connId: 0,
      startMs: 100,
      durationMs: DURATIONS[i],
      progress: 0,
      state: 'queued' as const,
      stallMs: 0,
    }));
  } else {
    return RESOURCES.map((_, i) => ({
      resourceIndex: i,
      connId: i, // each gets its own QUIC stream
      startMs: 50,
      durationMs: DURATIONS[i],
      progress: 0,
      state: 'queued' as const,
      stallMs: 0,
    }));
  }
}

function freshState(proto: Protocol): ProtocolState {
  return {
    bars: buildBars(proto),
    running: false,
    done: false,
    totalSimMs: 0,
    status: 'Press Start to begin the simulation.',
    stallActive: false,
    rafId: null,
    startRealMs: 0,
    totalPausedRealMs: 0,
    stallRealStart: 0,
  };
}

// ─────────────────────────────────────────────
// Concept card data
// ─────────────────────────────────────────────
interface ConceptSection {
  label: string;
  icon: string;
  items: string[];
}

const CONCEPTS: Record<Protocol, { introduced: ConceptSection; problems: ConceptSection }> = {
  http1: {
    introduced: {
      label: 'What HTTP/1.1 introduced',
      icon: '✅',
      items: [
        'Persistent connections (keep-alive) let several requests reuse one TCP connection instead of paying connection setup for every file.',
        'Chunked transfer encoding lets the server start streaming before it knows the final content length, useful for generated pages and long responses.',
        'Virtual hosting uses the Host header so one IP address can serve many domains and the server still knows which site was requested.',
        'Pipelining tried to send multiple requests without waiting, but responses still had to come back in order, so browsers largely disabled it.',
      ],
    },
    problems: {
      label: 'Problems remaining',
      icon: '⚠️',
      items: [
        'Head-of-line blocking per connection: a slow response can hold up everything queued behind it on that same connection.',
        'Browsers usually open about 6 TCP connections per origin, so extra resources wait even when the network could handle more parallel work.',
        'Headers are plain text and repeated on every request, so cookies and user-agent data waste bandwidth.',
        'No real multiplexing: each connection is still a queue, which is why old sites used domain sharding and sprite sheets to reduce requests.',
      ],
    },
  },
  http2: {
    introduced: {
      label: 'What HTTP/2 introduced',
      icon: '✅',
      items: [
        'Multiplexing lets HTML, CSS, JavaScript, images, and API calls share one TCP connection at the same time instead of waiting in separate queues.',
        'HPACK header compression stores repeated header names and values in a shared table, which is especially helpful when cookies are large.',
        'Binary framing splits requests and responses into typed frames so clients and servers can interleave work efficiently.',
        'Stream prioritization lets clients hint that render-critical CSS matters more than a below-the-fold image.',
        'Server push allowed servers to send resources early, but it was hard to tune and is deprecated in modern browsers.',
      ],
    },
    problems: {
      label: 'Problems remaining',
      icon: '⚠️',
      items: [
        'TCP head-of-line blocking remains below HTTP: one lost TCP packet can pause every HTTP/2 stream sharing that connection.',
        'Connection startup still needs TCP plus TLS negotiation before application data can flow, although connection reuse hides this after the first request.',
        'Because everything shares one TCP connection, packet loss on unreliable mobile networks can make HTTP/2 feel worse than its clean-lab benchmark.',
      ],
    },
  },
  http3: {
    introduced: {
      label: 'What HTTP/3 introduced',
      icon: '✅',
      items: [
        'QUIC runs over UDP and implements reliability per stream, so packet loss in one stream does not freeze unrelated streams.',
        'Connection setup combines transport and TLS 1.3 security, making repeat connections especially fast with 0-RTT resumption.',
        'Encryption is mandatory in HTTP/3, so middleboxes cannot silently rewrite protocol details the way they sometimes did with older HTTP.',
        'Connection migration keeps the same logical connection when a device switches networks, such as moving from WiFi to mobile data.',
      ],
    },
    problems: {
      label: 'Remaining considerations',
      icon: '⚠️',
      items: [
        'Some corporate networks, firewalls, and legacy middleware block or degrade UDP, so clients need fallback to HTTP/2.',
        'QUIC moves transport behavior into user space, which gives browsers faster evolution but can increase CPU cost.',
        'Debugging, packet capture, and observability are improving, but TCP-based HTTP still has more mature operational tooling.',
      ],
    },
  },
};

const PROTO_INFO: Record<Protocol, { year: string; transport: string; innovation: string; connections: string; accent: string }> = {
  http1: {
    year: '1997',
    transport: 'TCP',
    innovation: 'Persistent keep-alive connections',
    connections: '6 parallel TCP connections',
    accent: '#3b82f6',
  },
  http2: {
    year: '2015',
    transport: 'TCP + TLS (ALPN)',
    innovation: 'Multiplexed streams over 1 connection',
    connections: '1 TCP connection, 8+ streams',
    accent: '#8b5cf6',
  },
  http3: {
    year: '2022',
    transport: 'QUIC / UDP',
    innovation: '1-RTT setup (0-RTT on resume) + independent QUIC streams',
    connections: '1 QUIC connection, 8 independent streams',
    accent: '#22c55e',
  },
};

// ─────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────
@Component({
  selector: 'app-http-versions',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './http-versions.component.html',
  styleUrl: './http-versions.component.scss',
})
export class HttpVersionsComponent implements OnDestroy {
  @Input() compact = false;

  activeTab = signal<Protocol | 'compare'>('http1');

  // Per-protocol state — kept outside signals to avoid deep tracking overhead
  states: Record<Protocol, ProtocolState> = {
    http1: freshState('http1'),
    http2: freshState('http2'),
    http3: freshState('http3'),
  };

  // Expose constants to template
  readonly TIMELINE_MS = TIMELINE_MS;
  readonly RESOURCES   = RESOURCES;
  readonly CONN_COLORS = CONN_COLORS;
  readonly TYPE_COLORS = TYPE_COLORS;
  readonly PROTO_INFO  = PROTO_INFO;
  readonly CONCEPTS    = CONCEPTS;
  readonly PROTOCOLS: Protocol[] = ['http1', 'http2', 'http3'];

  // Signals for template change detection
  tick = signal(0);

  readonly timeAxis = [0, 100, 200, 300, 400, 500, 600, 700];

  constructor(private cdr: ChangeDetectorRef, private zone: NgZone) {}

  // ── Tab ───────────────────────────────────────────────────
  setTab(tab: Protocol | 'compare') {
    this.activeTab.set(tab);
  }

  isActive(tab: Protocol | 'compare') {
    return this.activeTab() === tab;
  }

  // ── Bar style helpers ─────────────────────────────────────
  barColor(proto: Protocol, bar: BarState): string {
    if (bar.state === 'stalled') return '#f97316';
    if (proto === 'http1') return CONN_COLORS[bar.connId % CONN_COLORS.length];
    return TYPE_COLORS[RESOURCES[bar.resourceIndex].type] ?? '#94a3b8';
  }

  barLeft(bar: BarState): string {
    return (bar.startMs / TIMELINE_MS * 100) + '%';
  }

  barWidth(bar: BarState): string {
    return (bar.progress * bar.durationMs / TIMELINE_MS * 100) + '%';
  }

  ghostLeft(bar: BarState): string {
    return (bar.startMs / TIMELINE_MS * 100) + '%';
  }

  ghostWidth(bar: BarState): string {
    return (bar.durationMs / TIMELINE_MS * 100) + '%';
  }

  tickLeft(ms: number): string {
    return (ms / TIMELINE_MS * 100) + '%';
  }

  totalTimeDisplay(proto: Protocol): string {
    const s = this.states[proto];
    const ms = s.totalSimMs;
    if (!s.running && !s.done) return '—';
    return ms.toFixed(0) + ' ms';
  }

  connGroupsForHttp1(): { connId: number; indices: number[] }[] {
    const map = new Map<number, number[]>();
    this.states.http1.bars.forEach((b, i) => {
      if (!map.has(b.connId)) map.set(b.connId, []);
      map.get(b.connId)!.push(i);
    });
    return Array.from(map.entries()).map(([connId, indices]) => ({ connId, indices }));
  }

  // ── Simulation control ────────────────────────────────────
  start(proto: Protocol) {
    const s = this.states[proto];
    if (s.running) return;
    s.running = true;
    s.done = false;
    s.startRealMs = performance.now();
    s.status = proto === 'http1'
      ? 'Loading across 6 TCP connections…'
      : proto === 'http2'
        ? 'Multiplexing 8 streams on 1 TCP connection…'
        : 'Sending 8 independent QUIC streams simultaneously…';
    this.scheduleRaf(proto);
  }

  reset(proto: Protocol) {
    const s = this.states[proto];
    if (s.rafId) cancelAnimationFrame(s.rafId);
    this.states[proto] = freshState(proto);
    this.tick.update(t => t + 1);
  }

  simulatePacketLoss(proto: Protocol) {
    const s = this.states[proto];
    if (!s.running || s.stallActive || s.done) return;

    s.stallActive = true;
    s.stallRealStart = performance.now();
    if (s.rafId) cancelAnimationFrame(s.rafId);
    s.rafId = null;

    // Mark which bars are stalled
    if (proto === 'http1') {
      // Only connection 0 stalls
      s.bars.forEach(b => {
        if (b.connId === 0 && b.state === 'loading') b.state = 'stalled';
      });
      s.status = 'Connection 0 stalled (packet loss). Other connections continue running.';
    } else if (proto === 'http2') {
      // ALL streams stall — TCP HOL blocking
      s.bars.forEach(b => {
        if (b.state === 'loading' || b.state === 'queued') b.state = 'stalled';
      });
      s.status = 'TCP head-of-line blocking — ALL streams frozen! One lost packet halts everything.';
    } else {
      // Only stream 2 stalls
      s.bars.forEach(b => {
        if (b.connId === 2 && b.state === 'loading') b.state = 'stalled';
      });
      s.status = 'QUIC stream 2 stalled. All other streams keep flowing independently.';
    }

    this.tick.update(t => t + 1);
    this.cdr.detectChanges();

    setTimeout(() => {
      this.zone.run(() => {
        const elapsed = performance.now() - s.stallRealStart;
        s.totalPausedRealMs += elapsed;

        // Restore stalled bars and add stallMs offset
        s.bars.forEach(b => {
          if (b.state === 'stalled') {
            b.stallMs += STALL_DURATION;
            b.state = 'loading';
          }
        });

        s.stallActive = false;
        s.status = proto === 'http1'
          ? 'Packet loss recovered. Connection 0 resumes.'
          : proto === 'http2'
            ? 'Packet recovered — all streams resume together.'
            : 'Stream 2 recovered. Other streams never paused.';

        this.scheduleRaf(proto);
      });
    }, STALL_REAL_MS);
  }

  private scheduleRaf(proto: Protocol) {
    this.zone.runOutsideAngular(() => {
      const loop = (timestamp: number) => {
        const s = this.states[proto];
        const realElapsed = timestamp - s.startRealMs - s.totalPausedRealMs;
        const simElapsed  = realElapsed * SPEED;

        let allDone = true;

        s.bars.forEach(b => {
          if (b.state === 'stalled') { allDone = false; return; }
          const effectiveElapsed = simElapsed - b.startMs - b.stallMs;
          if (effectiveElapsed < 0) {
            b.state = 'queued';
            b.progress = 0;
            allDone = false;
          } else {
            const p = Math.min(effectiveElapsed / b.durationMs, 1);
            b.progress = p;
            if (p < 1) {
              b.state = 'loading';
              allDone = false;
            } else {
              b.state = 'done';
            }
          }
        });

        s.totalSimMs = simElapsed;

        if (allDone) {
          s.running = false;
          s.done = true;
          s.totalSimMs = s.bars.reduce((acc, b) => Math.max(acc, b.startMs + b.stallMs + b.durationMs), 0);
          s.status = proto === 'http1'
            ? `Done! Total: ${s.totalSimMs.toFixed(0)} simulated ms. Notice the queuing delays on connections.`
            : proto === 'http2'
              ? `Done! Total: ${s.totalSimMs.toFixed(0)} simulated ms. All streams completed via multiplexing.`
              : `Done! Total: ${s.totalSimMs.toFixed(0)} simulated ms. Fastest: one-round-trip setup + independent streams.`;
          this.zone.run(() => { this.tick.update(t => t + 1); this.cdr.detectChanges(); });
          return;
        }

        this.zone.run(() => { this.tick.update(t => t + 1); this.cdr.detectChanges(); });
        s.rafId = requestAnimationFrame(loop);
      };
      this.states[proto].rafId = requestAnimationFrame(loop);
    });
  }

  // ── Compare tab helpers ───────────────────────────────────
  startAll() {
    this.PROTOCOLS.forEach(p => {
      if (!this.states[p].running && !this.states[p].done) this.start(p);
    });
  }

  resetAll() {
    this.PROTOCOLS.forEach(p => this.reset(p));
  }

  allRunningOrDone(): boolean {
    return this.PROTOCOLS.every(p => this.states[p].running || this.states[p].done);
  }

  compareWinner(): Protocol | null {
    const all = this.PROTOCOLS.every(p => this.states[p].done);
    if (!all) return null;
    let best: Protocol = 'http1';
    let bestTime = Infinity;
    this.PROTOCOLS.forEach(p => {
      if (this.states[p].totalSimMs < bestTime) {
        bestTime = this.states[p].totalSimMs;
        best = p;
      }
    });
    return best;
  }

  isWinner(proto: Protocol): boolean {
    return this.compareWinner() === proto;
  }

  protoLabel(p: Protocol): string {
    return p === 'http1' ? 'HTTP/1.1' : p === 'http2' ? 'HTTP/2' : 'HTTP/3';
  }

  ngOnDestroy() {
    this.PROTOCOLS.forEach(p => {
      const s = this.states[p];
      if (s.rafId) cancelAnimationFrame(s.rafId);
    });
  }
}
