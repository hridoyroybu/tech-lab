import { Routes } from '@angular/router';

export const LOAD_BALANCING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./load-balancing.component').then(m => m.LoadBalancingComponent),
  },
];
