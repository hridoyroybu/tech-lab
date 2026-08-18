import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { AuthService } from '../../core/auth/auth.service';

interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
}

@Component({
  selector: 'app-jwt',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './jwt.component.html',
  styleUrl: './jwt.component.scss',
})
export class JwtComponent {
  rawToken = signal('');
  decoded = signal<DecodedJwt | null>(null);
  error = signal<string | null>(null);
  activeSection = signal<'header' | 'payload' | 'signature'>('payload');

  constructor(private auth: AuthService) {}

  get user() { return this.auth.getUser(); }

  loadMyToken() {
    const token = this.auth.getAccessToken();
    if (token) {
      this.rawToken.set(token);
      this.parse(token);
    }
  }

  onInput(value: string) {
    this.rawToken.set(value);
    const trimmed = value.trim();
    if (!trimmed) {
      this.decoded.set(null);
      this.error.set(null);
      return;
    }
    this.parse(trimmed);
  }

  /** Splits a JWT into its 3 segments and base64-decodes header + payload as JSON. */
  private parse(token: string) {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) {
        this.decoded.set(null);
        this.error.set('A JWT must have exactly 3 parts separated by dots.');
        return;
      }
      const header = JSON.parse(this.base64Decode(parts[0]));
      const payload = JSON.parse(this.base64Decode(parts[1]));
      this.decoded.set({ header, payload, signature: parts[2] });
      this.error.set(null);
    } catch {
      this.decoded.set(null);
      this.error.set('Could not decode token — make sure it\'s a valid JWT.');
    }
  }

  /** Decodes a base64url string (with UTF-8 awareness) back to a JSON string. */
  private base64Decode(str: string): string {
    // URL-safe base64 → standard base64
    const padded = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = padded.length % 4;
    const padded2 = pad ? padded + '='.repeat(4 - pad) : padded;
    return decodeURIComponent(
      Array.from(atob(padded2))
        .map(c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(''),
    );
  }

  /** Compares the JWT `exp` claim against current time to render a Valid/Expired badge with human delta. */
  get expiryStatus(): { label: string; cls: string; detail: string } | null {
    const payload = this.decoded()?.payload;
    if (!payload || !payload['exp']) return null;
    const exp = payload['exp'] as number;
    const now = Math.floor(Date.now() / 1000);
    const diff = exp - now;
    if (diff < 0) {
      return { label: 'Expired', cls: 'status-expired', detail: `expired ${this.humanDiff(-diff)} ago` };
    }
    return { label: 'Valid', cls: 'status-valid', detail: `expires in ${this.humanDiff(diff)}` };
  }

  private humanDiff(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
    return `${Math.floor(seconds / 86400)}d`;
  }

  formatTs(value: unknown): string {
    if (typeof value !== 'number') return String(value);
    const d = new Date(value * 1000);
    return `${value} → ${d.toISOString()}`;
  }

  isTimestamp(key: string): boolean {
    return ['exp', 'iat', 'nbf', 'auth_time'].includes(key);
  }

  fieldHint(key: string): string {
    const hints: Record<string, string> = {
      alg: 'Signing algorithm (e.g. RS256 = RSA + SHA-256)',
      typ: 'Token type — always "JWT"',
      kid: 'Key ID — identifies which signing key to use from the JWKS endpoint',
      iss: 'Issuer — who created and signed the token',
      sub: 'Subject — the principal this token represents (usually a user ID)',
      aud: 'Audience — who the token is intended for',
      exp: 'Expiration time (Unix timestamp) — token must not be accepted after this',
      iat: 'Issued at (Unix timestamp) — when the token was created',
      nbf: 'Not before (Unix timestamp) — token must not be used before this',
      jti: 'JWT ID — unique identifier for this token (used to prevent replay)',
      email: 'User email claim',
      email_verified: 'Whether the user\'s email has been verified',
      token_use: 'Cognito claim — "access" for API access, "id" for user info',
      scope: 'OAuth scopes granted to this token',
      client_id: 'OAuth client that requested this token',
      username: 'Cognito username',
      'cognito:username': 'Cognito username (legacy format)',
    };
    return hints[key] ?? '';
  }

  /** Tokenizes the raw JWT into header/payload/signature segments for color-coded display. */
  get coloredToken(): { part: string; cls: string }[] {
    const raw = this.rawToken().trim();
    if (!raw) return [];
    const parts = raw.split('.');
    if (parts.length !== 3) return [{ part: raw, cls: 'tok-plain' }];
    return [
      { part: parts[0], cls: 'tok-header' },
      { part: '.', cls: 'tok-dot' },
      { part: parts[1], cls: 'tok-payload' },
      { part: '.', cls: 'tok-dot' },
      { part: parts[2], cls: 'tok-sig' },
    ];
  }

  copyToken() {
    navigator.clipboard.writeText(this.rawToken().trim());
  }

  clear() {
    this.rawToken.set('');
    this.decoded.set(null);
    this.error.set(null);
  }
}
