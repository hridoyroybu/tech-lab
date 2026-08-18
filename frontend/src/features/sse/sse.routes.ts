import { Routes } from '@angular/router';

export const SSE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./sse.component').then(m => m.SseComponent),
  },
];
