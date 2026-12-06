import { Logger } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { EmbeddingProvider } from './embedding-provider.js';
import { RETRYABLE_STATUSES, retryDelayMs } from './openai-chat-provider.js';

export interface OpenAiEmbeddingOptions {
  // Any OpenAI-compatible API, e.g. https://api.openai.com/v1.
  baseUrl: string;
  apiKey: string;
  model: string;
  dimension: number;
  // Waits between retries. Replaced in tests, so they do not really wait.
  sleep?: (ms: number) => Promise<void>;
}

interface EmbeddingsResponse {
  // Gemini leaves out `index` when it is 0 (the default value in its wire format).
  data: { index?: number; embedding: number[] }[];
}

const TIMEOUT_MS = 60_000;

// Calls an OpenAI-compatible embeddings REST endpoint with fetch. One POST request per call,
// so the official SDK would add a dependency without making the code simpler.
export class OpenAiEmbeddingProvider extends EmbeddingProvider {
  readonly dimension: number;
  private readonly logger = new Logger(OpenAiEmbeddingProvider.name);
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: OpenAiEmbeddingOptions) {
    super();
    this.dimension = options.dimension;
    this.sleep = options.sleep ?? ((ms) => delay(ms));
  }

  async embed(
    texts: string[],
    { retries = 0 }: { retries?: number } = {},
  ): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/embeddings`;
    let response: Response;
    for (let attempt = 0; ; attempt++) {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          'Content-Type': 'application/json',
        },
        // text-embedding-3 and gemini-embedding models can shorten their vectors; asking for
        // the configured size keeps the vectors matching the database column.
        body: JSON.stringify({
          model: this.options.model,
          input: texts,
          dimensions: this.dimension,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        break;
      }
      // The error body says what went wrong (bad key, rate limit…). It never contains our key.
      const details = await response.text();
      if (attempt < retries && RETRYABLE_STATUSES.includes(response.status)) {
        // Free tiers limit tokens per minute; the provider says how long to wait.
        const delayMs = retryDelayMs(response, details, attempt);
        this.logger.warn(
          `Embeddings request got ${response.status}; retrying in ${Math.round(delayMs / 1000)} s`,
        );
        await this.sleep(delayMs);
        continue;
      }
      throw new Error(
        `OpenAI embeddings request failed (${response.status}): ${details.slice(0, 500)}`,
      );
    }

    const body = (await response.json()) as EmbeddingsResponse;
    // Sorted by index, so vector i always belongs to text i.
    const vectors = [...body.data]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((item) => item.embedding);
    if (
      vectors.length !== texts.length ||
      vectors.some((v) => v.length !== this.dimension)
    ) {
      throw new Error('OpenAI embeddings response does not match the request');
    }
    return vectors;
  }
}
