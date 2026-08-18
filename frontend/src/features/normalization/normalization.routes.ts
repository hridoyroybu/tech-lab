import { Routes } from '@angular/router';

export const NORMALIZATION_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./normalization.component').then(m => m.NormalizationComponent),
  },
];
