import { Routes } from '@angular/router';

export const MEMORY_LEAKS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./memory-leaks.component').then(m => m.MemoryLeaksComponent),
  },
];
