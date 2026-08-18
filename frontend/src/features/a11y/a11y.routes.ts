import { Routes } from '@angular/router';

export const A11Y_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./a11y-shell.component').then(m => m.A11yShellComponent),
  },
];
