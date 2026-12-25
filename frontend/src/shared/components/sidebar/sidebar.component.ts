import { Component, signal, computed } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/auth/auth.service';
import { HAS_BACKEND, isSimulatedRoute } from '../../../core/config/app-mode';

interface NavLink {
  label: string;
  route: string;
  icon: string;
}

interface NavItem extends NavLink {
  /** Read from features.data.ts, the one list of real/simulated labels. */
  simulated: boolean;
}

interface NavGroup<T = NavItem> {
  label: string;
  icon: string;
  items: T[];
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
  constructor(private auth: AuthService) { }

  get user() {
    return this.auth.getUser();
  }

  /** Online (no backend) only browser-only pages exist, so the filter is fixed. */
  readonly hasBackend = HAS_BACKEND;

  filter = signal<FilterMode>(HAS_BACKEND ? 'all' : 'simulated');

  setFilter(f: FilterMode): void {
    if (!this.hasBackend) return;
    this.filter.set(f);
  }

  readonly groups: NavGroup[] = withLabels([
    {
      label: 'Web Security',
      icon: '🛡️',
      items: [
        { label: 'How Internet Works', route: '/internet', icon: '🌍' },
        { label: 'How Browsers Work', route: '/browser', icon: '🖥️' },
        { label: 'Server Security', route: '/server-security', icon: '🛡️' },
        { label: 'API Security', route: '/api-security', icon: '🔑' },
        { label: 'Hashing', route: '/hashing', icon: '#' },
        { label: 'CORS', route: '/cors', icon: '🌐' },
        { label: 'SQL Injection', route: '/sql-injection', icon: '💉' },
        { label: 'Rate Limiting', route: '/rate-limit', icon: '🚦' },
      ],
    },
    {
      label: 'Frontend',
      icon: '🎨',
      items: [
        { label: 'Accessibility', route: '/a11y', icon: '♿' },
        { label: 'Debounce & Throttle', route: '/debounce', icon: '⏱' },
        { label: 'JWT Inspector', route: '/jwt', icon: '🔐' },
        { label: 'Browser Storage', route: '/storage', icon: '💾' },
        { label: 'Event Loop', route: '/event-loop', icon: '🔄' },
        { label: 'Web Workers', route: '/web-workers', icon: '⚙️' },
        { label: 'Memory Leaks', route: '/memory-leaks', icon: '🧠' },
      ],
    },
    {
      label: 'Networking',
      icon: '🔌',
      items: [
        { label: 'HTTP & HTTPS', route: '/http', icon: '🌐' },
        { label: 'Server-Sent Events', route: '/sse', icon: '📡' },
        { label: 'DNS + TLS', route: '/dns-tls', icon: '🔒' },
        { label: 'Web Push', route: '/push', icon: '🔔' },
        { label: 'WebSockets', route: '/websockets', icon: '⚡' },
        { label: 'GraphQL', route: '/graphql', icon: '◈' },
      ],
    },
    {
      label: 'Caching',
      icon: '🗃',
      items: [
        { label: 'Redis', route: '/redis', icon: '🔴' },
      ],
    },
    {
      label: 'Backend Patterns',
      icon: '⚙️',
      items: [
        { label: 'Message Queues', route: '/message-queues', icon: '📬' },
        { label: 'Observability', route: '/observability', icon: '📊' },
        { label: 'Load Balancing', route: '/load-balancing', icon: '⚖️' },
        { label: 'Concurrency & Locks', route: '/concurrency', icon: '🔒' },
      ],
    },
    {
      label: 'Database',
      icon: '🗄️',
      items: [
        { label: 'N+1 Problem', route: '/n-plus-one', icon: '⚡' },
        { label: 'ACID', route: '/acid', icon: '🏦' },
        { label: 'Normalization', route: '/normalization', icon: '📐' },
        { label: 'Inventory Hub', route: '/inventory-hub', icon: 'IH' },
        { label: 'ORM / Prisma', route: '/orm-lab', icon: 'OR' },
        { label: 'DataFlowHub', route: '/dataflow-hub', icon: 'DF' },
        { label: 'Scale Hub', route: '/scale-hub', icon: 'SH' },
        { label: 'Indexing', route: '/indexing', icon: 'IX' },
      ],
    },
    {
      label: 'Architecture',
      icon: '🏛',
      items: [
        { label: 'Low Level Design', route: '/low-level-design', icon: '🧱' },
        { label: 'Design Principles', route: '/solid', icon: '🏗️' },
        { label: 'GoF Patterns (12)', route: '/design-patterns', icon: '🧩' },
        { label: 'MVC · MVP · MVVM', route: '/patterns', icon: '📐' },
      ],
    },
    {
      label: 'Cloud',
      icon: '☁️',
      items: [
        { label: 'Lambda', route: '/lambda', icon: 'λ' },
        { label: 'DynamoDB', route: '/dynamodb', icon: '🗄' },
        { label: 'S3 Upload', route: '/s3', icon: '📦' },
      ],
    },
    {
      label: 'Developer',
      icon: '📖',
      items: [
        { label: 'Dev Guide', route: '/dev-guide', icon: '🗺️' },
      ],
    },
  ]);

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

/** Adds each link's real/simulated label from features.data.ts. */
function withLabels(groups: NavGroup<NavLink>[]): NavGroup[] {
  return groups.map(g => ({
    ...g,
    items: g.items.map(item => ({ ...item, simulated: isSimulatedRoute(item.route) })),
  }));
}
