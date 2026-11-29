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

// Calls the OpenAI Chat Completions REST endpoint (or a compatible one, e.g. Google Gemini's) with fetch and stream: true, like the
// embedding provider (no SDK). The response is Server-Sent Events: lines of "data: {json}",
// separated by blank lines, ending with "data: [DONE]".
export class OpenAiChatProvider extends ChatProvider {
  constructor(private readonly options: OpenAiChatOptions) {
    super();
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
  private async post(
    body: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<Response> {
    const timeout = AbortSignal.timeout(timeoutMs);
    // A trailing slash in the configured URL must not produce "//chat/completions".
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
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
    if (!response.ok) {
      // The error body says what went wrong (bad key, rate limit…). It never contains our key.
      const details = (await response.text()).slice(0, 500);
      throw new Error(
        `OpenAI chat request failed (${response.status}): ${details}`,
      );
    }
    return response;
  }
}

// The new piece of the answer in one event. Some events carry none (e.g. the first one, with the role).
function textOf(payload: string): string | null {
  const chunk = JSON.parse(payload) as ChatCompletionChunk;
  return chunk.choices[0]?.delta.content ?? null;
}
