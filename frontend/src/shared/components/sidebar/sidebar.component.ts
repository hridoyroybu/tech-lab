import { Component, signal, computed } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth/auth.service';

interface NavItem {
  label: string;
  route: string;
  icon: string;
  /** true = pure frontend / browser-only, no real backend calls */
  simulated: boolean;
}

interface NavGroup {
  label: string;
  icon: string;
  items: NavItem[];
}

type FilterMode = 'all' | 'real' | 'simulated';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, CommonModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
  constructor(private auth: AuthService) {}

  get user() {
    return this.auth.getUser();
  }

  filter = signal<FilterMode>('all');

  setFilter(f: FilterMode): void {
    this.filter.set(f);
  }

  readonly groups: NavGroup[] = [
    {
      label: 'Web Security',
      icon: '🛡️',
      items: [
        { label: 'How Internet Works', route: '/internet',         icon: '🌍', simulated: true  },
        { label: 'How Browsers Work',  route: '/browser',          icon: '🖥️', simulated: true  },
        { label: 'Server Security',    route: '/server-security',  icon: '🛡️', simulated: false },
        { label: 'API Security',       route: '/api-security',     icon: '🔑', simulated: true  },
        { label: 'Hashing',            route: '/hashing',          icon: '#',  simulated: true  },
        { label: 'CORS',               route: '/cors',             icon: '🌐', simulated: false },
        { label: 'SQL Injection',      route: '/sql-injection',    icon: '💉', simulated: false },
        { label: 'Rate Limiting',      route: '/rate-limit',       icon: '🚦', simulated: false },
      ],
    },
    {
      label: 'Frontend',
      icon: '🎨',
      items: [
        { label: 'Accessibility',       route: '/a11y',        icon: '♿', simulated: true  },
        { label: 'Debounce & Throttle', route: '/debounce',    icon: '⏱', simulated: true  },
        { label: 'JWT Inspector',       route: '/jwt',         icon: '🔐', simulated: false },
        { label: 'Browser Storage',     route: '/storage',     icon: '💾', simulated: true  },
        { label: 'Event Loop',          route: '/event-loop',  icon: '🔄', simulated: true  },
        { label: 'Web Workers',         route: '/web-workers', icon: '⚙️', simulated: true  },
        { label: 'Memory Leaks',        route: '/memory-leaks', icon: '🧠', simulated: true  },
      ],
    },
    {
      label: 'Networking',
      icon: '🔌',
      items: [
        { label: 'HTTP & HTTPS',       route: '/http',           icon: '🌐', simulated: false },
        { label: 'Server-Sent Events', route: '/sse',           icon: '📡', simulated: false },
        { label: 'DNS + TLS',          route: '/dns-tls',        icon: '🔒', simulated: true  },
        { label: 'Web Push',       route: '/push',           icon: '🔔', simulated: false },
        { label: 'WebSockets',     route: '/websockets',     icon: '⚡', simulated: false },
        { label: 'GraphQL',        route: '/graphql',        icon: '◈',  simulated: false },
      ],
    },
    {
      label: 'Caching',
      icon: '🗃',
      items: [
        { label: 'Redis', route: '/redis', icon: '🔴', simulated: false },
      ],
    },
    {
      label: 'Backend Patterns',
      icon: '⚙️',
      items: [
        { label: 'Message Queues',  route: '/message-queues',  icon: '📬', simulated: false },
        { label: 'Observability',   route: '/observability',   icon: '📊', simulated: false },
        { label: 'Load Balancing',  route: '/load-balancing',  icon: '⚖️', simulated: false },
        { label: 'Concurrency & Locks', route: '/concurrency', icon: '🔒', simulated: false },
      ],
    },
    {
      label: 'Database',
      icon: '🗄️',
      items: [
        { label: 'N+1 Problem',   route: '/n-plus-one',   icon: '⚡', simulated: false },
        { label: 'ACID',          route: '/acid',          icon: '🏦', simulated: false },
        { label: 'Normalization', route: '/normalization', icon: '📐', simulated: true  },
        { label: 'PostgreSQL Lab', route: '/postgres-lab', icon: 'PG', simulated: false },
        { label: 'ORM / Prisma',   route: '/orm-lab',      icon: 'OR', simulated: true  },
        { label: 'DataFlowHub',    route: '/dataflow-hub', icon: 'DF', simulated: false },
        { label: 'Scale Hub',      route: '/scale-hub',    icon: 'SH', simulated: false },
        { label: 'Indexing',      route: '/indexing',      icon: 'IX', simulated: false },
      ],
    },
    {
      label: 'Architecture',
      icon: '🏛',
      items: [
        { label: 'MVC · MVP · MVVM',  route: '/patterns',        icon: '📐', simulated: true },
        { label: 'GoF Patterns (12)', route: '/design-patterns', icon: '🧩', simulated: true },
        { label: 'SOLID Principles',  route: '/solid',           icon: '🏗️', simulated: true },
      ],
    },
    {
      label: 'Cloud',
      icon: '☁️',
      items: [
        { label: 'Lambda',    route: '/lambda',   icon: 'λ',  simulated: false },
        { label: 'DynamoDB',  route: '/dynamodb', icon: '🗄', simulated: false },
        { label: 'S3 Upload', route: '/s3',       icon: '📦', simulated: false },
      ],
    },
    {
      label: 'Developer',
      icon: '📖',
      items: [
        { label: 'Dev Guide', route: '/dev-guide', icon: '🗺️', simulated: true },
      ],
    },
  ];

  filteredGroups = computed(() => {
    const f = this.filter();
    if (f === 'all') return this.groups;
    return this.groups
      .map(g => ({
        ...g,
        items: g.items.filter(item => f === 'real' ? !item.simulated : item.simulated),
      }))
      .filter(g => g.items.length > 0);
  });

  isBadgeIcon(icon: string): boolean {
    return ['PG', 'OR', 'DF', 'IX'].includes(icon);
  }
}
