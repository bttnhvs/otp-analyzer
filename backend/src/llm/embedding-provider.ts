// Turns texts into vectors for similarity search (ARCHITECTURE.md 6).
// An abstract class rather than an interface, so it can also serve as the DI token:
// services inject EmbeddingProvider and get whichever implementation the config selects.
export abstract class EmbeddingProvider {
  abstract readonly dimension: number;

  // Returns one vector per text, in the same order.
  abstract embed(texts: string[]): Promise<number[][]>;
}
