import { Routes } from '@angular/router';

export const DEBOUNCE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./debounce.component').then(m => m.DebounceComponent),
  },
];
