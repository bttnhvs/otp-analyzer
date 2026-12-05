import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthStore } from '../auth/auth-store';
import { API_BASE } from './api-base-url';
import type { CitationDto, MessageFilters } from './conversations';
import { SseParser } from './sse-parser';

export type ChatStreamEvent =
  | { type: 'token'; text: string }
  | { type: 'citations'; citations: CitationDto[] }
  | { type: 'done'; messageId: string };

// What the stream fails with. The message can be shown to the user.
export class ChatStreamError extends Error {}

const GENERIC_ERROR = 'The answer could not be generated. Please try again.';
const INTERRUPTED_ERROR =
  'The connection was interrupted before the answer finished. Please try again.';

// Sends a question and emits the answer as it streams (ARCHITECTURE.md 7, "Streaming").
// The endpoint is a POST, so the browser's EventSource (GET only) cannot be used: the response is read with
// fetch. HTTP interceptors do not run for fetch, so this adds the token and handles a 401 itself.
@Injectable({ providedIn: 'root' })
export class ChatStreamApi {
  private readonly authStore = inject(AuthStore);
  private readonly router = inject(Router);
  // fetch, not HttpClient, so the interceptor does not add the backend host here.
  private readonly apiBase = inject(API_BASE);

  // Unsubscribing aborts the request; the backend then stops the model and saves nothing.
  // The Observable completes only after the `done` event, so a completed answer is always a saved one.
  send(
    conversationId: string,
    content: string,
    filters?: MessageFilters,
  ): Observable<ChatStreamEvent> {
    return new Observable<ChatStreamEvent>((subscriber) => {
      const abort = new AbortController();

      this.read(conversationId, { content, filters }, abort.signal, (event) =>
        subscriber.next(event),
      ).then(
        () => subscriber.complete(),
        (error: unknown) => {
          if (!abort.signal.aborted) {
            subscriber.error(error);
          }
        },
      );

      return () => abort.abort();
    });
  }

  private async read(
    conversationId: string,
    body: { content: string; filters?: MessageFilters },
    signal: AbortSignal,
    emit: (event: ChatStreamEvent) => void,
  ): Promise<void> {
    const response = await fetch(`${this.apiBase}/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.authStore.token() ?? ''}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    }).catch(() => {
      if (signal.aborted) throw signal.reason;
      throw new ChatStreamError('Could not reach the server. Please try again.');
    });

    if (response.status === 401) {
      // Same as the auth interceptor: the token expired or is no longer valid.
      this.authStore.logout();
      void this.router.navigateByUrl('/login');
      throw new ChatStreamError('Your session has expired. Please log in again.');
    }
    if (!response.ok || !response.body) {
      throw new ChatStreamError(await errorMessage(response));
    }

    const parser = new SseParser();
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let finished = false;
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        if (signal.aborted) throw signal.reason;
        throw new ChatStreamError(INTERRUPTED_ERROR);
      });
      if (done) {
        // The stream ended without `done`: the answer was cut off (for example the server restarted),
        // so it was not saved either.
        if (!finished) throw new ChatStreamError(INTERRUPTED_ERROR);
        return;
      }
      for (const { event, data } of parser.push(value)) {
        const payload = JSON.parse(data);
        switch (event) {
          case 'token':
            emit({ type: 'token', text: payload.text });
            break;
          case 'citations':
            emit({ type: 'citations', citations: payload });
            break;
          case 'done':
            finished = true;
            emit({ type: 'done', messageId: payload.messageId });
            break;
          case 'error':
            throw new ChatStreamError(payload.message ?? GENERIC_ERROR);
        }
      }
    }
  }
}

// A 4xx/5xx before the stream started has the usual JSON error body: { statusCode, message, error }.
async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    return typeof message === 'string' && message ? message : GENERIC_ERROR;
  } catch {
    return GENERIC_ERROR;
  }
}
