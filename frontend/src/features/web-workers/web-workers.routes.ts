import { Routes } from '@angular/router';

export const WEB_WORKERS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./web-workers.component').then(m => m.WebWorkersComponent),
  },
];
