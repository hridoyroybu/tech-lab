import { Routes } from '@angular/router';

export const LOW_LEVEL_DESIGN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./low-level-design.component').then(m => m.LowLevelDesignComponent),
  },
];
