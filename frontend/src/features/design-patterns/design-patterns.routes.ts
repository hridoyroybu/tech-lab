import { Routes } from '@angular/router';

export const DESIGN_PATTERNS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./design-patterns.component').then(m => m.DesignPatternsComponent),
  },
];
