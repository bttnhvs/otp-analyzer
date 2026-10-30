import { EmbeddingProvider } from './embedding-provider.js';

export interface OpenAiEmbeddingOptions {
  apiKey: string;
  model: string;
  dimension: number;
}

interface EmbeddingsResponse {
  data: { index: number; embedding: number[] }[];
}

const ENDPOINT = 'https://api.openai.com/v1/embeddings';
const TIMEOUT_MS = 60_000;

// Calls the OpenAI embeddings REST endpoint with fetch. One POST request per call,
// so the official SDK would add a dependency without making the code simpler.
export class OpenAiEmbeddingProvider extends EmbeddingProvider {
  readonly dimension: number;

  constructor(private readonly options: OpenAiEmbeddingOptions) {
    super();
    this.dimension = options.dimension;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        'Content-Type': 'application/json',
      },
      // text-embedding-3 models can shorten their vectors; asking for the configured size
      // keeps the vectors matching the database column.
      body: JSON.stringify({
        model: this.options.model,
        input: texts,
        dimensions: this.dimension,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      // The error body says what went wrong (bad key, rate limit…). It never contains our key.
      const details = (await response.text()).slice(0, 500);
      throw new Error(
        `OpenAI embeddings request failed (${response.status}): ${details}`,
      );
    }

    const body = (await response.json()) as EmbeddingsResponse;
    // Sorted by index, so vector i always belongs to text i.
    const vectors = [...body.data]
      .sort((a, b) => a.index - b.index)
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
