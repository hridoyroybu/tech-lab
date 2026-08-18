import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { environment } from '../../environments/environment';

type Method = 'frontend' | 'backend';

interface SaveNoteResult {
  OK?: boolean;
  message?: string;
  itemId?: string;
  invokedVia?: string;
  [key: string]: unknown;
}

type State =
  | { status: 'idle' }
  | { status: 'loading'; method: Method }
  | { status: 'success'; method: Method; result: SaveNoteResult; elapsed: number }
  | { status: 'error'; method: Method; message: string };

@Component({
  selector: 'app-lambda',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './lambda.component.html',
  styleUrl: './lambda.component.scss',
})
export class LambdaComponent {
  itemId = '';
  title = '';
  notes = '';
  addedBy = '';
  state = signal<State>({ status: 'idle' });

  constructor(private http: HttpClient, private auth: AuthService) {
    const user = this.auth.getUser();
    if (user?.email) this.addedBy = user.email;
  }

  get isLoading(): boolean { return this.state().status === 'loading'; }
  get canSubmit(): boolean {
    return this.itemId.trim().length > 0 && this.title.trim().length > 0 && this.addedBy.trim().length > 0 && !this.isLoading;
  }

  get loadingState() { return this.state().status === 'loading' ? this.state() as { status: 'loading'; method: Method } : null; }
  get successState() { return this.state().status === 'success' ? this.state() as { status: 'success'; method: Method; result: SaveNoteResult; elapsed: number } : null; }
  get errorState()   { return this.state().status === 'error'   ? this.state() as { status: 'error';   method: Method; message: string } : null; }

  generateId(): void {
    this.itemId = crypto.randomUUID();
  }

  private get notePayload() {
    return {
      body: JSON.stringify({
        itemId:  this.itemId.trim(),
        title:   this.title.trim(),
        notes:   this.notes.trim(),
        addedBy: this.addedBy.trim(),
      }),
    };
  }

  private resetForm() {
    this.itemId = '';
    this.title = '';
    this.notes = '';
  }

  /** Direct call: browser → API Gateway (ID token in Authorization) */
  async callViaFrontend(): Promise<void> {
    if (!this.canSubmit) return;
    this.state.set({ status: 'loading', method: 'frontend' });
    const start = Date.now();

    const idToken = this.auth.getIdToken() ?? '';
    const headers = new HttpHeaders({
      'Authorization': idToken,
      'Content-Type': 'application/json',
    });

    try {
      const result = await firstValueFrom(
        this.http.post<SaveNoteResult>(environment.apiGatewayUrl, this.notePayload, { headers })
      );
      this.state.set({ status: 'success', method: 'frontend', result: { ...result, invokedVia: 'api-gateway-direct' }, elapsed: Date.now() - start });
      this.resetForm();
    } catch (err: unknown) {
      this.state.set({ status: 'error', method: 'frontend', message: this.extractError(err) });
    }
  }

  /** Proxied call: browser → Express (access token) → API Gateway (ID token) */
  async callViaBackend(): Promise<void> {
    if (!this.canSubmit) return;
    this.state.set({ status: 'loading', method: 'backend' });
    const start = Date.now();

    const accessToken = this.auth.getAccessToken() ?? '';
    const idToken     = this.auth.getIdToken() ?? '';
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${accessToken}`,
      'X-Id-Token': idToken,
    });

    try {
      const result = await firstValueFrom(
        this.http.post<SaveNoteResult>(
          `${environment.apiBaseUrl}/api/lambda/invoke`,
          this.notePayload,
          { headers }
        )
      );
      this.state.set({ status: 'success', method: 'backend', result, elapsed: Date.now() - start });
      this.resetForm();
    } catch (err: unknown) {
      this.state.set({ status: 'error', method: 'backend', message: this.extractError(err) });
    }
  }

  private extractError(err: unknown): string {
    if (err instanceof Error) return err.message;
    const e = err as { error?: { error?: string; message?: string } };
    return e?.error?.error ?? e?.error?.message ?? 'Unknown error';
  }
}
