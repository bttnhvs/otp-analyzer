import { Routes } from '@angular/router';

// Routes of the chat feature, loaded only when the user opens /chat.
// ChatPage stays on screen with the conversation list; the child route fills its main area.
export const chatRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./chat-page').then((m) => m.ChatPage),
    children: [
      {
        path: '',
        loadComponent: () => import('./chat-empty').then((m) => m.ChatEmpty),
      },
      {
        path: ':id',
        loadComponent: () => import('./conversation-thread').then((m) => m.ConversationThread),
      },
    ],
  },
];
