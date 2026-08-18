import { Routes } from '@angular/router';

export const INDEXING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./indexing.component').then(m => m.IndexingComponent),
  },
];
