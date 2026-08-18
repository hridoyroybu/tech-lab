import { Routes } from '@angular/router';

export const POSTGRES_LAB_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./postgres-lab.component').then(m => m.PostgresLabComponent),
  },
];
