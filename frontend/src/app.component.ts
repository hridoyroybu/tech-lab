import { Component, OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NavComponent } from './shared/components/nav/nav.component';
import { SidebarComponent } from './shared/components/sidebar/sidebar.component';
import { FooterComponent } from './shared/components/footer/footer.component';
import { MessagePopupsComponent } from './shared/components/message-popups/message-popups.component';
import { PushRegistrationService } from './core/push/push-registration.service';
import { ThemeService } from './core/theme/theme.service';
import { HAS_BACKEND } from './core/config/app-mode';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavComponent, SidebarComponent, FooterComponent, MessagePopupsComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  constructor(
    private pushReg: PushRegistrationService,
    private theme: ThemeService,
  ) {}

  ngOnInit(): void {
    this.theme.theme();

    // Silently re-register any existing push subscription with the backend.
    // Runs on every page load so the backend's in-memory store stays in sync
    // even after restarts — regardless of which route the user is on.
    // Online (no backend) there is no server to sync with.
    if (HAS_BACKEND) this.pushReg.syncSubscription();
  }
}
