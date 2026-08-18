import { Routes } from '@angular/router';

export const OBSERVABILITY_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./observability.component').then(m => m.ObservabilityComponent),
  },
];
