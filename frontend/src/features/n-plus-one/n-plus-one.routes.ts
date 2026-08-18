import { Routes } from '@angular/router';

export const N_PLUS_ONE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./n-plus-one.component').then(m => m.NPlusOneComponent),
  },
];
