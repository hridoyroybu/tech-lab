import { Routes } from '@angular/router';
import { InventoryLayoutComponent } from './layout/inventory-layout.component';

export const INVENTORY_HUB_ROUTES: Routes = [
  {
    path: '',
    component: InventoryLayoutComponent,
    children: [
      { path: '', title: 'Inventory Hub — Dashboard', loadComponent: () => import('./dashboard/ih-dashboard.component').then(m => m.InventoryDashboardComponent) },
      { path: 'orders', title: 'Inventory Hub — Orders', loadComponent: () => import('./orders/ih-orders.component').then(m => m.InventoryOrdersComponent) },
      { path: 'shipments', title: 'Inventory Hub — Shipments', loadComponent: () => import('./shipments/ih-shipments.component').then(m => m.InventoryShipmentsComponent) },
      { path: 'admin', title: 'Inventory Hub — Admin', loadComponent: () => import('./admin/ih-admin.component').then(m => m.InventoryAdminComponent) },
      { path: 'monitoring', title: 'Inventory Hub — Monitoring', loadComponent: () => import('./monitoring/ih-monitoring.component').then(m => m.InventoryMonitoringComponent) },
      { path: 'learn', title: 'Inventory Hub — How it works', loadComponent: () => import('./learn/ih-learn.component').then(m => m.InventoryLearnComponent) },
    ],
  },
];
