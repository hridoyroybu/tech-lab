import { Routes } from '@angular/router';

export const HTTP_CACHE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./http-cache.component').then(m => m.HttpCacheComponent),
  },
];
