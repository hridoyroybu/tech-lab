import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

export type PatternTab = 'mvvm' | 'mvc' | 'mvp';

@Component({
  selector: 'app-patterns',
  standalone: true,
  imports: [PageHeaderComponent, PlainIntroComponent],
  templateUrl: './patterns.component.html',
  styleUrl: './patterns.component.scss',
})
export class PatternsComponent {
  activeTab: PatternTab = 'mvvm';

  setTab(tab: PatternTab): void {
    this.activeTab = tab;
  }

  // ── MVVM code snippets ──────────────────────────────────────
  readonly mvvmViewModelCode = `
// frontend/src/features/storage/storage.component.ts

export class StorageComponent {
  // ↓ View binds to these — no manual DOM updates needed
  entries: StorageEntry[] = [];
  activeTab: StorageTab = 'local';
  newKey = '';
  newVal = '';

  add(): void {
    localStorage.setItem(this.newKey, this.newVal);
    this.loadEntries(); // mutate state → View auto-refreshes
  }

  loadEntries(): void {
    // ViewModel never touches the DOM directly
    this.entries = Object.keys(localStorage).map(k => ({
      key: k, val: localStorage.getItem(k) ?? ''
    }));
  }
}`.trim();

  readonly mvvmViewCode = `
<!-- frontend/src/features/storage/storage.component.html -->

<!-- Two-way binding: keeps input in sync with ViewModel property -->
<input [(ngModel)]="newKey" placeholder="key" />
<input [(ngModel)]="newVal" placeholder="value" />
<button (click)="add()">Add</button>

<!-- One-way binding: ViewModel.entries → rendered list -->
@for (e of entries; track e.key) {
  <div class="entry-row">
    <span>{{ e.key }}</span>   <!-- auto-updates when entries changes -->
    <span>{{ e.val }}</span>
  </div>
}`.trim();

  readonly mvvmModelCode = `
// frontend/src/core/auth/auth.service.ts

export class AuthService {
  private accessToken: string | null = null;
  private idToken:     string | null = null;

  isAuthenticated(): boolean {
    return !!this.accessToken;
  }

  getUser(): JwtPayload | null {
    if (!this.idToken) return null;
    return this.decodeToken(this.idToken);
  }
  // ↑ Pure logic — works the same in a unit test, a CLI, or any UI
}`.trim();

  // ── MVC code snippets ───────────────────────────────────────
  readonly mvcControllerCode = `
// backend/src/routes/redis.routes.ts

// Controller — orchestrates, does not store data or contain logic
router.post('/set', async (req, res) => {
  const { key, value, ttl } = req.body; // ① extract input

  if (!key || !value) {
    res.status(400).json({ error: 'key and value required' });
    return;
  }

  const client = getRedisClient(); // ② call Model
  if (ttl) await client.set(key, value, 'EX', ttl);
  else     await client.set(key, value);

  res.json({ success: true, key }); // ③ return View
});`.trim();

  readonly mvcModelCode = `
// backend/src/lib/redis.ts

// Model — data layer, zero knowledge of HTTP or the response format
let _client: Redis | null = null;

export function getRedisClient(): Redis {
  if (!_client)
    _client = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
  return _client;
  // ↑ Returns the connection; the Controller decides what to do with it
}`.trim();

  readonly mvcViewCode = `
// The View — serialised JSON sent to the client
{
  "success": true,
  "key":     "username"
}

// In a traditional web MVC (Rails, Django) the View would be an HTML template.
// In a REST API the View is the JSON contract — same separation, different format.`.trim();

  // ── MVP code snippets ───────────────────────────────────────
  readonly mvpViewCode = `
// Hypothetical — IStorageView.ts

// The View is defined as an interface — making it mockable in tests
interface IStorageView {
  renderEntries(entries: StorageEntry[]): void;
  showError(message: string): void;
  clearForm(): void;
}

// The concrete View (e.g. a DOM component) implements it:
class StorageDomView implements IStorageView {
  renderEntries(entries: StorageEntry[]): void {
    // manually build DOM — no data binding
    this.listEl.innerHTML = entries
      .map(e => \`<div>\${e.key}: \${e.val}</div>\`)
      .join('');
  }
  showError(msg: string): void { this.errorEl.textContent = msg; }
  clearForm(): void  { this.keyInput.value = this.valInput.value = ''; }
}`.trim();

  readonly mvpPresenterCode = `
// Hypothetical — StoragePresenter.ts

class StoragePresenter {
  // ↓ Direct reference to the View — the defining trait of MVP
  constructor(private view: IStorageView) {}

  add(key: string, value: string): void {
    if (!key || !value) {
      this.view.showError('Key and value are required'); // ← imperative
      return;
    }
    localStorage.setItem(key, value);           // call Model
    this.view.renderEntries(this.loadAll());    // ← imperatively update View
    this.view.clearForm();                      // ← tell View to reset
  }

  // Easy to unit-test: inject a mock IStorageView
  // const p = new StoragePresenter(mockView);
  // p.add('key', 'val');
  // expect(mockView.renderEntries).toHaveBeenCalled();
}`.trim();

  readonly mvpModelCode = `
// Model is identical across all three patterns.
// The only difference is who calls it and who updates the UI.

// MVC  → Controller calls Model, then formats View (JSON / HTML)
// MVP  → Presenter calls Model, then calls view.render() directly
// MVVM → ViewModel calls Model, then mutates state; View binds automatically`.trim();
}
