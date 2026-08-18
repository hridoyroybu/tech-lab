import { Routes } from '@angular/router';

export const EVENT_LOOP_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./event-loop.component').then(m => m.EventLoopComponent),
  },
];
