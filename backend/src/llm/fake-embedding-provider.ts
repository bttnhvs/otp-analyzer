import { EmbeddingProvider } from './embedding-provider.js';

// No API, no cost: used in tests and when no real provider is configured.
// Each word is hashed into one of the vector's positions ("feature hashing"), so texts that share
// words get similar vectors. Good enough to test retrieval; meaningless for real questions.
export class FakeEmbeddingProvider extends EmbeddingProvider {
  constructor(readonly dimension: number) {
    super();
  }

  embed(texts: string[]): Promise<number[][]> {
    return Promise.resolve(texts.map((text) => this.vectorOf(text)));
  }

  private vectorOf(text: string): number[] {
    const vector = Array.from({ length: this.dimension }, () => 0);
    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    for (const word of words) {
      vector[hash(word) % this.dimension] += 1;
    }
    // Cosine similarity is undefined for an all-zero vector, so give an empty text one non-zero value.
    if (words.length === 0) {
      vector[0] = 1;
    }
    // Unit length, like real embedding vectors.
    const length = Math.hypot(...vector);
    return vector.map((value) => value / length);
  }
}

// FNV-1a: a tiny, well-known string hash. Deterministic, so the same text always gets the same vector.
function hash(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
