import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AuthService } from '../../core/auth/auth.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface ScanResult {
  method: string;
  rowsExamined: number;
  rowsReturned: number;
  durationMs: number;
  sample: any[];
  explanation: string;
  plan?: {
    nodeType: string;
    indexName: string | null;
    actualRows: number;
    rowsRemovedByFilter: number;
    executionTimeMs: number;
  };
}

interface CompareResult {
  customerId: number;
  totalRows: number;
  scan:  { durationMs: number; rowsExamined: number; rowsReturned: number; planNode?: string; };
  index: { durationMs: number; rowsExamined: number; rowsReturned: number; planNode?: string; indexName?: string | null; };
  speedupX: number;
}

interface Stats {
  totalRows: number;
  uniqueCustomers: number;
  avgOrdersPerCustomer: number;
  indexSize: number;
  indexedTable?: string;
  indexName?: string;
  database?: string;
}

@Component({
  selector: 'app-indexing',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './indexing.component.html',
  styleUrl: './indexing.component.scss',
})
export class IndexingComponent implements OnInit {

  customerId = 42;
  scanResult:    ScanResult | null = null;
  indexResult:   ScanResult | null = null;
  compareResult: CompareResult | null = null;
  stats: Stats | null = null;

  scanLoading    = false;
  indexLoading   = false;
  compareLoading = false;

  // B-tree visualization state
  activeNode: number | null = null;

  constructor(private http: HttpClient, private auth: AuthService) {}

  ngOnInit(): void { this.loadStats(); }

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this.auth.getAccessToken() ?? ''}` });
  }

  private api(path: string): string {
    return `${environment.apiBaseUrl}/api/indexing/${path}`;
  }

  loadStats(): void {
    this.http.get<Stats>(this.api('stats'), { headers: this.headers() })
      .subscribe({ next: s => this.stats = s, error: () => {} });
  }

  /** Forces a full table scan on the server (no index) — used to demo worst-case row examination. */
  runScan(): void {
    this.scanLoading = true;
    this.http.get<ScanResult>(this.api(`scan?customerId=${this.customerId}`), { headers: this.headers() })
      .subscribe({ next: r => { this.scanResult = r; this.scanLoading = false; }, error: () => this.scanLoading = false });
  }

  /** Same lookup but via the indexed column — should examine far fewer rows. */
  runIndex(): void {
    this.indexLoading = true;
    this.http.get<ScanResult>(this.api(`index?customerId=${this.customerId}`), { headers: this.headers() })
      .subscribe({ next: r => { this.indexResult = r; this.indexLoading = false; }, error: () => this.indexLoading = false });
  }

  /** Asks the backend to run both queries back-to-back so the speedupX ratio is comparable. */
  runCompare(): void {
    this.compareLoading = true;
    this.scanResult = null;
    this.indexResult = null;
    this.http.get<CompareResult>(this.api(`compare?customerId=${this.customerId}`), { headers: this.headers() })
      .subscribe({ next: r => { this.compareResult = r; this.compareLoading = false; }, error: () => this.compareLoading = false });
  }

  get scanBarWidth(): number {
    if (!this.compareResult) return 100;
    const max = Math.max(this.compareResult.scan.durationMs, this.compareResult.index.durationMs);
    return max > 0 ? (this.compareResult.scan.durationMs / max) * 100 : 100;
  }

  get indexBarWidth(): number {
    if (!this.compareResult) return 0;
    const max = Math.max(this.compareResult.scan.durationMs, this.compareResult.index.durationMs);
    return max > 0 ? (this.compareResult.index.durationMs / max) * 100 : 1;
  }

  // Simple B-tree nodes for visualization (values represent key ranges)
  readonly btreeNodes = [
    { id: 0, value: 5000, level: 0, label: '5000', type: 'root' },
    { id: 1, value: 2500, level: 1, label: '2500', type: 'internal' },
    { id: 2, value: 7500, level: 1, label: '7500', type: 'internal' },
    { id: 3, value: 1250, level: 2, label: '1250', type: 'leaf' },
    { id: 4, value: 3750, level: 2, label: '3750', type: 'leaf' },
    { id: 5, value: 6250, level: 2, label: '6250', type: 'leaf' },
    { id: 6, value: 8750, level: 2, label: '8750', type: 'leaf' },
  ];

  /**
   * Simulates a B-tree descent for the visualization: root → one internal →
   * one leaf, branching on the customerId midpoint at each level. Not a real
   * index — purely for animating the lookup path.
   */
  searchPath(target: number): number[] {
    // Simulate B-tree traversal path for given customerId
    const path = [0]; // always visit root
    if (target <= 5000) {
      path.push(1); // left internal
      if (target <= 2500) path.push(3); else path.push(4);
    } else {
      path.push(2); // right internal
      if (target <= 7500) path.push(5); else path.push(6);
    }
    return path;
  }

  get highlightedPath(): number[] {
    return this.searchPath(this.customerId);
  }

  isOnPath(nodeId: number): boolean {
    return this.highlightedPath.includes(nodeId);
  }
}
