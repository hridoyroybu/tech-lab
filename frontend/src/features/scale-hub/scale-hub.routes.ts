import { Routes } from '@angular/router';
import { ShLayoutComponent } from './layout/sh-layout.component';

export const SCALE_HUB_ROUTES: Routes = [
  {
    path: '',
    component: ShLayoutComponent,
    children: [
      {
        path: '',
        loadComponent: () => import('./overview/sh-overview.component').then(m => m.ShOverviewComponent),
        title: 'Scale Hub — Control center',
      },
      {
        path: 'payments',
        loadComponent: () => import('./payments/sh-payments.component').then(m => m.ShPaymentsComponent),
        title: 'Scale Hub — Payments sandbox',
      },
      {
        path: 'shards',
        loadComponent: () => import('./shards/sh-shards.component').then(m => m.ShShardsComponent),
        title: 'Scale Hub — Shards',
      },
      {
        path: 'load',
        loadComponent: () => import('./load/sh-load.component').then(m => m.ShLoadComponent),
        title: 'Scale Hub — Load & overload',
      },
      {
        path: 'labs',
        loadComponent: () => import('./labs/sh-labs.component').then(m => m.ShLabsComponent),
        title: 'Scale Hub — Labs',
      },
      {
        path: 'events',
        loadComponent: () => import('./events/sh-events.component').then(m => m.ShEventsComponent),
        title: 'Scale Hub — Event pipeline',
      },
    ],
  },
];
