import { Routes } from '@angular/router';

export const PUSH_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./push.component').then(m => m.PushComponent),
  },
];
