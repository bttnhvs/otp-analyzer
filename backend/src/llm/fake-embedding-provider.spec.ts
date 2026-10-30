import { FakeEmbeddingProvider } from './fake-embedding-provider.js';

function cosine(a: number[], b: number[]): number {
  // Vectors are unit length, so the dot product is the cosine similarity.
  return a.reduce((sum, value, i) => sum + value * b[i], 0);
}

describe('FakeEmbeddingProvider', () => {
  const provider = new FakeEmbeddingProvider(64);

  it('returns unit-length vectors of the configured size', async () => {
    const [vector, empty] = await provider.embed([
      'Net interest income grew',
      '',
    ]);

    expect(vector).toHaveLength(64);
    expect(Math.hypot(...vector)).toBeCloseTo(1);
    expect(Math.hypot(...empty)).toBeCloseTo(1);
  });

  it('gives the same text the same vector', async () => {
    const [a, b] = await provider.embed(['ROE 17.5%', 'ROE 17.5%']);

    expect(a).toEqual(b);
  });

  it('makes texts with shared words more similar than unrelated texts', async () => {
    const [question, related, unrelated] = await provider.embed([
      'What was the net interest income?',
      'Net interest income increased by 13%',
      'Board members and their shareholding',
    ]);

    expect(cosine(question, related)).toBeGreaterThan(
      cosine(question, unrelated),
    );
  });
});
