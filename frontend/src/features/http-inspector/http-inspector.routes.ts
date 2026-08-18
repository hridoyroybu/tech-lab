import { Routes } from '@angular/router';

export const HTTP_INSPECTOR_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./http-inspector.component').then(m => m.HttpInspectorComponent),
  },
];
