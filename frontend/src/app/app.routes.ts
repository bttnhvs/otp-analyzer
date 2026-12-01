import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Log in – OTP Analyzer',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: 'register',
    title: 'Register – OTP Analyzer',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register').then((m) => m.Register),
  },
  {
    // Every page below requires a logged-in user.
    path: '',
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'OTP Analyzer',
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
      },
      {
        path: 'documents',
        title: 'Documents – OTP Analyzer',
        loadChildren: () =>
          import('./features/documents/documents.routes').then((m) => m.documentsRoutes),
      },
      {
        path: 'chat',
        title: 'Chat – OTP Analyzer',
        loadChildren: () => import('./features/chat/chat.routes').then((m) => m.chatRoutes),
      },
      {
        path: 'dashboard',
        title: 'Metrics – OTP Analyzer',
        loadChildren: () =>
          import('./features/dashboard/dashboard.routes').then((m) => m.dashboardRoutes),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
