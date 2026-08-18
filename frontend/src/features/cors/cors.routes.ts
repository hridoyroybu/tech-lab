import { Routes } from '@angular/router';

export const CORS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./cors.component').then(m => m.CorsComponent),
  },
];
