import { Routes } from '@angular/router';

export const BROWSER_ENGINE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./browser-engine.component').then(m => m.BrowserEngineComponent),
  },
];
