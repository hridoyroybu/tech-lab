import { Routes } from '@angular/router';
import { DfhLayoutComponent } from './layout/dfh-layout.component';
import { DfhDashboardComponent } from './dashboard/dfh-dashboard.component';

export const DATAFLOW_HUB_ROUTES: Routes = [
  {
    path: '',
    component: DfhLayoutComponent,
    children: [
      {
        path: '',
        component: DfhDashboardComponent,
        title: 'DataFlowHub — Dashboard',
      },
      {
        path: 'upload',
        loadComponent: () => import('./upload/dfh-upload.component').then(m => m.DfhUploadComponent),
        title: 'DataFlowHub — Upload',
      },
      {
        path: 'jobs',
        loadComponent: () => import('./job-list/dfh-job-list.component').then(m => m.DfhJobListComponent),
        title: 'DataFlowHub — Jobs',
      },
      {
        path: 'jobs/:id',
        loadComponent: () => import('./job-detail/dfh-job-detail.component').then(m => m.DfhJobDetailComponent),
        title: 'DataFlowHub — Job Details',
      },
    ],
  },
];
