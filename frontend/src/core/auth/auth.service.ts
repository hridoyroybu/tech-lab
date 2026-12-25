import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AUTH_VIA_BACKEND } from '../config/app-mode';

interface TokenResponse {
  access_token: string;
  id_token: string;
  expires_in: number;
  refresh_token?: string;
}

interface CognitoUser {
  sub: string;
  email: string;
}

interface StoredUserInfo {
  email: string;
}

const USER_INFO_KEY    = 'user_info';
const ACCESS_TOKEN_KEY = 'access_token';
const ID_TOKEN_KEY     = 'id_token';
const REFRESH_TOKEN_KEY = 'refresh_token';
const EXPIRES_AT_KEY    = 'expires_at';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private accessToken: string | null = null;
  private idToken: string | null = null;

  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private http: HttpClient, private router: Router) {
    this.accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    this.idToken     = localStorage.getItem(ID_TOKEN_KEY);
    // If we restored tokens, schedule proactive refresh based on stored expiry
    const expiresAt = Number(localStorage.getItem(EXPIRES_AT_KEY));
    if (this.accessToken && expiresAt) {
      this.scheduleRefresh(expiresAt);
    }
  }

  /** Kicks off the default Cognito hosted-UI login (no specific IdP). */
  async login(): Promise<void> {
    return this.loginWithProvider();
  }

  /**
   * Starts the OAuth2 Authorization Code + PKCE flow against Cognito.
   * Generates a verifier/challenge pair, persists the verifier in sessionStorage
   * for the callback to consume, then redirects the browser to the auth endpoint.
   */
  async loginWithProvider(provider?: 'Google' | 'GitHub'): Promise<void> {
    const verifier = this.generateCodeVerifier();
    const challenge = await this.generateCodeChallenge(verifier);
    sessionStorage.setItem('pkce_verifier', verifier);

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: environment.cognitoClientId,
      redirect_uri: environment.cognitoRedirectUri,
      scope: 'openid email',
      code_challenge_method: 'S256',
      code_challenge: challenge,
    });

    // Adding identity_provider bypasses the Cognito hosted UI and goes
    // directly to the social provider's OAuth consent screen
    if (provider) {
      params.set('identity_provider', provider);
    }

    window.location.href = `https://${environment.cognitoAuthDomain}/oauth2/authorize?${params}`;
  }

  /**
   * Completes the PKCE flow: trades the authorization code (plus the
   * sessionStorage-stored verifier) for tokens via the backend, then persists
   * the tokens and decoded user info.
   */
  async exchangeCode(code: string): Promise<void> {
    const verifier = sessionStorage.getItem('pkce_verifier');
    if (!verifier) throw new Error('No PKCE verifier found in session');
    sessionStorage.removeItem('pkce_verifier');

    let tokens: TokenResponse;
    if (AUTH_VIA_BACKEND) {
      const params = new HttpParams()
        .set('code', code)
        .set('redirect_uri', environment.cognitoRedirectUri)
        .set('code_verifier', verifier);
      tokens = await firstValueFrom(
        this.http.get<TokenResponse>(`${environment.apiBaseUrl}/auth/callback`, { params })
      );
    } else {
      tokens = await this.cognitoToken({
        grant_type: 'authorization_code',
        code,
        redirect_uri: environment.cognitoRedirectUri,
        code_verifier: verifier,
      });
    }

    this.storeTokens(tokens);
    this.saveUserInfo();
  }

  isAuthenticated(): boolean {
    return this.accessToken !== null;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getIdToken(): string | null {
    return this.idToken;
  }

  /** Decodes the ID token JWT payload (middle segment) into user claims. */
  getUser(): CognitoUser | null {
    if (!this.idToken) return null;
    try {
      const payload = this.idToken.split('.')[1];
      const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
      return { sub: decoded['sub'], email: decoded['email'] };
    } catch {
      return null;
    }
  }

  /** Persists tokens to memory + localStorage and arms the refresh timer. */
  private storeTokens(tokens: TokenResponse): void {
    this.accessToken = tokens.access_token;
    this.idToken     = tokens.id_token;
    const expiresAt  = Date.now() + tokens.expires_in * 1000;

    localStorage.setItem(ACCESS_TOKEN_KEY,  this.accessToken);
    localStorage.setItem(ID_TOKEN_KEY,      this.idToken);
    localStorage.setItem(EXPIRES_AT_KEY,    String(expiresAt));
    if (tokens.refresh_token) {
      localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
    }
    this.scheduleRefresh(expiresAt);
  }

  /**
   * Schedules a proactive token refresh 5 minutes before expiry.
   * If the token is already past the refresh window, refresh immediately.
   */
  private scheduleRefresh(expiresAt: number): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    // Refresh 5 minutes before expiry
    const delay = expiresAt - Date.now() - 5 * 60 * 1000;
    if (delay <= 0) {
      // Already expired or about to — refresh immediately
      this.refreshTokens();
      return;
    }
    this.refreshTimer = setTimeout(() => this.refreshTokens(), delay);
  }

  /**
   * Uses the stored refresh token to obtain a fresh access/ID token pair via
   * the backend. Falls back to a full logout if the refresh token is missing
   * or has been revoked/expired.
   */
  async refreshTokens(): Promise<void> {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      this.logout();
      return;
    }
    try {
      const tokens = AUTH_VIA_BACKEND
        ? await firstValueFrom(
            this.http.post<TokenResponse>(`${environment.apiBaseUrl}/auth/refresh`, { refresh_token: refreshToken })
          )
        : await this.cognitoToken({ grant_type: 'refresh_token', refresh_token: refreshToken });
      this.storeTokens(tokens);
    } catch {
      // Refresh token expired or invalid — force re-login
      this.logout();
    }
  }

  /** Caches a minimal email snapshot so the UI can render before tokens decode. */
  saveUserInfo(): void {
    const user = this.getUser();
    if (!user) return;
    const info: StoredUserInfo = {
      email: user.email,
    };
    localStorage.setItem(USER_INFO_KEY, JSON.stringify(info));
  }

  getExpiresAt(): number | null {
    const expiresAt = localStorage.getItem(EXPIRES_AT_KEY);
    return expiresAt ? Number(expiresAt) : null;
  }

  getSavedUserInfo(): StoredUserInfo | null {
    try {
      const raw = localStorage.getItem(USER_INFO_KEY);
      return raw ? (JSON.parse(raw) as StoredUserInfo) : null;
    } catch {
      return null;
    }
  }

  clearSavedUserInfo(): void {
    localStorage.removeItem(USER_INFO_KEY);
  }

  /**
   * Clears all token/user state locally and redirects to the Cognito logout
   * endpoint so the hosted-UI session is also terminated.
   */
  logout(): void {
    this.accessToken = null;
    this.idToken     = null;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(ID_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(EXPIRES_AT_KEY);
    this.clearSavedUserInfo();

    const params = new URLSearchParams({
      client_id: environment.cognitoClientId,
      logout_uri: this.appUrl(),
    });

    window.location.href = `https://${environment.cognitoAuthDomain}/logout?${params}`;
  }

  /**
   * Online (no backend): trade a code or refresh token with Cognito directly.
   * Safe without a client secret because the login uses PKCE; it needs a
   * Cognito app client that has no secret.
   */
  private cognitoToken(fields: Record<string, string>): Promise<TokenResponse> {
    const body = new HttpParams({ fromObject: { client_id: environment.cognitoClientId, ...fields } });
    return firstValueFrom(
      this.http.post<TokenResponse>(`https://${environment.cognitoAuthDomain}/oauth2/token`, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      })
    );
  }

  /**
   * The app's own address for the Cognito sign-out redirect, without a
   * trailing slash: 'http://localhost:4200' locally, and
   * 'https://<user>.github.io/tech-lab' on GitHub Pages (base href /tech-lab/).
   */
  private appUrl(): string {
    return new URL(document.baseURI).href.replace(/\/+$/, '');
  }

  /** Generates a 32-byte cryptographically random PKCE code verifier (base64url). */
  private generateCodeVerifier(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return btoa(String.fromCharCode(...array))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  /** SHA-256 hash of the verifier, base64url-encoded — the S256 PKCE challenge. */
  private async generateCodeChallenge(verifier: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }
}
