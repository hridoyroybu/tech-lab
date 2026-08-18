import { Routes } from '@angular/router';

export const ORM_LAB_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./orm-lab.component').then(m => m.OrmLabComponent),
  },
];
