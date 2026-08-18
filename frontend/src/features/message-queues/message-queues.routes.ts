import { Routes } from '@angular/router';

export const MESSAGE_QUEUE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./message-queues.component').then(m => m.MessageQueuesComponent),
  },
];
