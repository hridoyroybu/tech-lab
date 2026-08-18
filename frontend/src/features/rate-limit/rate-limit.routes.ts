import { Routes } from '@angular/router';

export const RATE_LIMIT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./rate-limit.component').then(m => m.RateLimitComponent),
  },
];
