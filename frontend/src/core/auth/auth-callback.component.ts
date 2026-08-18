import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.scss',
})
export class AuthCallbackComponent implements OnInit {
  error: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private auth: AuthService,
  ) { }

  /**
   * Reads the OAuth callback query params. If Cognito returned an error,
   * surface it; otherwise exchange the authorization code for tokens and
   * navigate home on success.
   */
  async ngOnInit(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    const cognitoError = params.get('error');
    if (cognitoError) {
      const description = params.get('error_description') ?? cognitoError;
      this.error = `Cognito error: ${description}`;
      return;
    }

    const code = params.get('code');
    if (!code) {
      this.error = 'No authorization code received.';
      return;
    }

    try {
      await this.auth.exchangeCode(code);
      await this.router.navigate(['/']);
    } catch (err: unknown) {
      const httpErr = err as { error?: { error?: string; error_description?: string; token_endpoint?: string } };
      const detail = httpErr?.error?.error_description ?? httpErr?.error?.error;
      console.log(detail);
      this.error = detail
        ? `Token exchange failed: ${detail}`
        : (err instanceof Error ? err.message : 'An unexpected error occurred.');
    }
  }

  retry(): void {
    this.auth.login();
  }
}
