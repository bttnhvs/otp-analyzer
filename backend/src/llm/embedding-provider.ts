// Turns texts into vectors for similarity search (ARCHITECTURE.md 6).
// An abstract class rather than an interface, so it can also serve as the DI token:
// services inject EmbeddingProvider and get whichever implementation the config selects.
export abstract class EmbeddingProvider {
  abstract readonly dimension: number;

  // Returns one vector per text, in the same order. `retries`: how often a rate-limited or busy
  // provider is asked again after a wait. Only for background work: a waiting user gets an error instead.
  abstract embed(
    texts: string[],
    options?: { retries?: number },
  ): Promise<number[][]>;
}
