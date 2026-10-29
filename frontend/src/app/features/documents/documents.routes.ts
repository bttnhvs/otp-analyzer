import { Routes } from '@angular/router';

// Routes of the documents feature, loaded only when the user opens /documents.
export const documentsRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./documents-list').then((m) => m.DocumentsList),
  },
  {
    // Optional ?page=N opens the PDF at that page.
    path: ':id',
    loadComponent: () => import('./document-viewer').then((m) => m.DocumentViewer),
  },
];
