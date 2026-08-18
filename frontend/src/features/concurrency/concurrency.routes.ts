import { Routes } from '@angular/router';

export const CONCURRENCY_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./concurrency.component').then(m => m.ConcurrencyComponent),
  },
];
