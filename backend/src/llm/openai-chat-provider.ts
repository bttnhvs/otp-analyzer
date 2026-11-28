import { type ChatMessage, ChatProvider } from './chat-provider.js';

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

// Time allowed until the response starts. Generating the answer itself can take longer.
const CONNECT_TIMEOUT_MS = 30_000;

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
    const connectTimeout = AbortSignal.timeout(CONNECT_TIMEOUT_MS);
    // A trailing slash in the configured URL must not produce "//chat/completions".
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.options.model,
        messages,
        stream: true,
      }),
      // Aborted by the caller (client disconnected) or by the timeout, whichever comes first.
      signal: signal
        ? AbortSignal.any([signal, connectTimeout])
        : connectTimeout,
    });

    if (!response.ok || !response.body) {
      // The error body says what went wrong (bad key, rate limit…). It never contains our key.
      const details = (await response.text()).slice(0, 500);
      throw new Error(
        `OpenAI chat request failed (${response.status}): ${details}`,
      );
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
}

// The new piece of the answer in one event. Some events carry none (e.g. the first one, with the role).
function textOf(payload: string): string | null {
  const chunk = JSON.parse(payload) as ChatCompletionChunk;
  return chunk.choices[0]?.delta.content ?? null;
}
