import { Logger } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import {
  type ChatMessage,
  ChatProvider,
  type JsonSchema,
} from './chat-provider.js';

export interface OpenAiChatOptions {
  // e.g. 'https://api.openai.com/v1'. Any service with an OpenAI-compatible Chat Completions API works.
  baseUrl: string;
  apiKey: string;
  model: string;
  // Waits between retries. Replaced in tests, so they do not really wait.
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

// One event of the streamed response. Only the fields we read are listed.
interface ChatCompletionChunk {
  choices: { delta: { content?: string | null } }[];
}

// The whole response, when it is not streamed. Only the fields we read are listed.
interface ChatCompletion {
  choices: { message: { content?: string | null } }[];
}

// Time allowed until a streamed response starts. Generating the answer itself can take longer.
const CONNECT_TIMEOUT_MS = 30_000;
// Time allowed for a whole JSON answer, which is only returned when it is complete.
const COMPLETE_TIMEOUT_MS = 60_000;

// Busy (503) or rate-limited (429): worth asking again later. Other errors (bad key, bad request) are not.
export const RETRYABLE_STATUSES = [429, 503];
// Only JSON answers are retried: they run in the background. In the chat the user is waiting
// and has a "Try again" button instead.
const JSON_RETRIES = 4;
// Free tiers count requests per minute, so the waits grow to a full minute.
const BACKOFF_MS = [5_000, 15_000, 30_000, 60_000];
const MAX_RETRY_DELAY_MS = 90_000;

// Calls the OpenAI Chat Completions REST endpoint (or a compatible one, e.g. Google Gemini's) with fetch and stream: true, like the
// embedding provider (no SDK). The response is Server-Sent Events: lines of "data: {json}",
// separated by blank lines, ending with "data: [DONE]".
export class OpenAiChatProvider extends ChatProvider {
  private readonly logger = new Logger(OpenAiChatProvider.name);
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(private readonly options: OpenAiChatOptions) {
    super();
    this.sleep =
      options.sleep ?? ((ms, signal) => delay(ms, undefined, { signal }));
  }

  async *stream(
    messages: ChatMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string> {
    const response = await this.post(
      { messages, stream: true },
      CONNECT_TIMEOUT_MS,
      signal,
    );
    if (!response.body) {
      throw new Error('OpenAI chat request failed: the response has no body');
    }

    // A network chunk can end in the middle of a line, so the unfinished part waits in `buffer`.
    let buffer = '';
    for await (const received of response.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      buffer += received;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) {
          continue; // blank separator lines
        }
        const payload = line.slice('data:'.length).trim();
        if (payload === '[DONE]') {
          return;
        }
        const text = textOf(payload);
        if (text) {
          yield text;
        }
      }
    }
  }

  // Not streamed: the JSON is only usable once it is complete. With response_format json_schema
  // ("structured outputs") the model is constrained to the schema; Gemini's compatible API supports it too.
  async completeJson(
    messages: ChatMessage[],
    schema: JsonSchema,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const response = await this.post(
      {
        messages,
        response_format: { type: 'json_schema', json_schema: schema },
      },
      COMPLETE_TIMEOUT_MS,
      signal,
      JSON_RETRIES,
    );
    const body = (await response.json()) as ChatCompletion;
    const content = body.choices[0]?.message.content;
    if (!content) {
      throw new Error('OpenAI chat request returned no content');
    }
    try {
      return JSON.parse(content) as unknown;
    } catch {
      throw new Error(
        `OpenAI chat request returned invalid JSON: ${content.slice(0, 200)}`,
      );
    }
  }

  // Sends one Chat Completions request and fails on an error status.
  // Sends one Chat Completions request and fails on an error status.
  // With retries > 0, a busy or rate-limited provider (429, 503) is asked again after a wait.
  private async post(
    body: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal,
    retries = 0,
  ): Promise<Response> {
    // A trailing slash in the configured URL must not produce "//chat/completions".
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    for (let attempt = 0; ; attempt++) {
      // Each attempt has its own timeout; the caller's signal stops all of them.
      const timeout = AbortSignal.timeout(timeoutMs);
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: this.options.model, ...body }),
        // Aborted by the caller (e.g. client disconnected) or by the timeout, whichever comes first.
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.ok) {
        return response;
      }
      // The error body says what went wrong (bad key, rate limit…). It never contains our key.
      const details = await response.text();
      if (attempt < retries && RETRYABLE_STATUSES.includes(response.status)) {
        const delayMs = retryDelayMs(response, details, attempt);
        this.logger.warn(
          `Chat request got ${response.status}; retrying in ${Math.round(delayMs / 1000)} s`,
        );
        await this.sleep(delayMs, signal);
        continue;
      }
      throw new Error(
        `OpenAI chat request failed (${response.status}): ${details.slice(0, 500)}`,
      );
    }
  }
}

// How long to wait before the next attempt. The provider's own hint wins: the standard Retry-After
// header (seconds), or the retryDelay ("37s") that Gemini puts in the error body. Otherwise BACKOFF_MS.
export function retryDelayMs(
  response: Response,
  details: string,
  attempt: number,
): number {
  const header = Number(response.headers.get('retry-after'));
  const fromBody = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(details)?.[1];
  const hintSeconds = header > 0 ? header : Number(fromBody ?? 0);
  const delayMs =
    hintSeconds > 0
      ? hintSeconds * 1000
      : BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)];
  return Math.min(delayMs, MAX_RETRY_DELAY_MS);
}

// The new piece of the answer in one event. Some events carry none (e.g. the first one, with the role).
function textOf(payload: string): string | null {
  const chunk = JSON.parse(payload) as ChatCompletionChunk;
  return chunk.choices[0]?.delta.content ?? null;
}
