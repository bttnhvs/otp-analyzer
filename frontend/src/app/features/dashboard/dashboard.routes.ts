import { Routes } from '@angular/router';

// Routes of the dashboard feature, loaded only when the user opens /dashboard.
export const dashboardRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./dashboard-page').then((m) => m.DashboardPage),
  },
];
