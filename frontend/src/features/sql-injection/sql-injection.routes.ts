import { Routes } from '@angular/router';

export const SQL_INJECTION_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./sql-injection.component').then(m => m.SqlInjectionComponent),
  },
];
