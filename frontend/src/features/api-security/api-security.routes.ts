import { Routes } from '@angular/router';

export const API_SECURITY_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./api-security.component').then(m => m.ApiSecurityComponent),
  },
];
