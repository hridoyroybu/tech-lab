import { Routes } from '@angular/router';

export const AWS_ROUTES: Routes = [
  { path: '', redirectTo: 'dynamodb', pathMatch: 'full' },
  {
    path: 'dynamodb',
    loadComponent: () => import('./dynamodb/dynamodb.component').then(m => m.DynamoDBComponent),
  },
  {
    path: 's3',
    loadComponent: () => import('./s3/s3.component').then(m => m.S3Component),
  },
];
