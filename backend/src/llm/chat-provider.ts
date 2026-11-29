export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// The shape the model's JSON answer must have, as a JSON Schema. `name` identifies it in the request.
export interface JsonSchema {
  name: string;
  schema: Record<string, unknown>;
}

// Generates answers with a chat model (ARCHITECTURE.md 6).
// An abstract class, like EmbeddingProvider, so it is also the DI token.
export abstract class ChatProvider {
  // Yields the answer in small text pieces as the model writes them.
  // Aborting the signal stops the request, so no more tokens are paid for.
  abstract stream(
    messages: ChatMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string>;

  // Asks for an answer in JSON that follows the schema, and returns it parsed.
  // The result is `unknown` on purpose: a model can still return something unexpected,
  // so the caller must validate it before use (ARCHITECTURE.md 5.3, step 3).
  abstract completeJson(
    messages: ChatMessage[],
    schema: JsonSchema,
    signal?: AbortSignal,
  ): Promise<unknown>;
}
