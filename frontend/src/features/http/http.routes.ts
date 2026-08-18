import { Routes } from '@angular/router';

export const HTTP_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./http.component').then(m => m.HttpComponent),
  },
];
