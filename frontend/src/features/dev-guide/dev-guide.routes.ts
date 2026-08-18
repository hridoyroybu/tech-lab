import { Routes } from '@angular/router';

export const DEV_GUIDE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./dev-guide.component').then(m => m.DevGuideComponent),
  },
];
