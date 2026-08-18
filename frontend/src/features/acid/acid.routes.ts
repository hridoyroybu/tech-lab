import { Routes } from '@angular/router';

export const ACID_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./acid.component').then(m => m.AcidComponent),
  },
];
