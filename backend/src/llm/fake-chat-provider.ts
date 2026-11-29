import {
  type ChatMessage,
  ChatProvider,
  type JsonSchema,
} from './chat-provider.js';

export const FAKE_ANSWER =
  'This is a fake answer for testing. It uses the first source [1].';

// No API, no cost: used in tests and when no real provider is configured.
// Streams a fixed answer word by word, so the streaming code paths still run.
// completeJson() returns a fixed value too: null by default, which a caller treats as "nothing found".
export class FakeChatProvider extends ChatProvider {
  constructor(
    private readonly answer = FAKE_ANSWER,
    private readonly jsonAnswer: unknown = null,
  ) {
    super();
  }

  async completeJson(
    _messages: ChatMessage[],
    _schema: JsonSchema,
    signal?: AbortSignal,
  ): Promise<unknown> {
    signal?.throwIfAborted();
    await Promise.resolve();
    return this.jsonAnswer;
  }

  async *stream(
    _messages: ChatMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string> {
    // Keeps the spaces: "This", " is", " a" …
    for (const piece of this.answer.match(/\s*\S+/g) ?? []) {
      signal?.throwIfAborted();
      // Lets other work run between pieces, like a real network stream.
      await Promise.resolve();
      yield piece;
    }
  }
}
