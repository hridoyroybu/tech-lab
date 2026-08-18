import { Routes } from '@angular/router';

export const SOLID_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./solid.component').then(m => m.SolidComponent),
  },
];
