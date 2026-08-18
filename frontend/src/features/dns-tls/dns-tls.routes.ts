import { Routes } from '@angular/router';

export const DNS_TLS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./dns-tls.component').then(m => m.DnsTlsComponent),
  },
];
