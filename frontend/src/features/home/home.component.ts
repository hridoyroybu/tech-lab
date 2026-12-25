import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { availableGroups } from '../../core/config/app-mode';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  constructor(private auth: AuthService) {}

  /** Online (no backend) this holds only the browser-only pages. */
  readonly groups = availableGroups();

  get isLoggedIn(): boolean {
    return this.auth.isAuthenticated();
  }

  get firstName(): string {
    const user = this.auth.getUser();
    if (!user) return 'there';
    return user.email.split(/[\s@]/)[0];
  }

  login(): void            { this.auth.login(); }
  loginWithGoogle(): void  { this.auth.loginWithProvider('Google'); }
}
