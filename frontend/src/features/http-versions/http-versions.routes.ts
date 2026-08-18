import { Routes } from '@angular/router';

export const HTTP_VERSIONS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./http-versions.component').then(m => m.HttpVersionsComponent),
  },
];
