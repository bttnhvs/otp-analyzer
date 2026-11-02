export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// Generates answers with a chat model (ARCHITECTURE.md 6).
// An abstract class, like EmbeddingProvider, so it is also the DI token.
// completeJson() for metric extraction is added in M5, when something uses it.
export abstract class ChatProvider {
  // Yields the answer in small text pieces as the model writes them.
  // Aborting the signal stops the request, so no more tokens are paid for.
  abstract stream(
    messages: ChatMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string>;
}
