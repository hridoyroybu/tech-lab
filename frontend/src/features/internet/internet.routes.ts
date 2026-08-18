import { Routes } from '@angular/router';

export const INTERNET_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./internet.component').then(m => m.InternetComponent),
  },
];
