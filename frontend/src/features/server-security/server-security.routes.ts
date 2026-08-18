import { Routes } from '@angular/router';

export const SERVER_SECURITY_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./server-security.component').then(m => m.ServerSecurityComponent),
  },
];
