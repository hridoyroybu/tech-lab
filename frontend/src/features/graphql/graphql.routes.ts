import { Routes } from '@angular/router';

export const GRAPHQL_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./graphql.component').then(m => m.GraphqlComponent),
  },
];
