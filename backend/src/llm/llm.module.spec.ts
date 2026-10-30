import type { ConfigService } from '@nestjs/config';
import { FakeEmbeddingProvider } from './fake-embedding-provider.js';
import { createEmbeddingProvider } from './llm.module.js';
import { OpenAiEmbeddingProvider } from './openai-embedding-provider.js';

function configWith(values: Record<string, unknown>): ConfigService {
  return {
    getOrThrow: (key: string) => {
      if (!(key in values)) throw new Error(`missing ${key}`);
      return values[key];
    },
  } as unknown as ConfigService;
}

describe('createEmbeddingProvider', () => {
  it('creates the OpenAI provider when it is configured', () => {
    const provider = createEmbeddingProvider(
      configWith({
        EMBEDDING_PROVIDER: 'openai',
        EMBEDDING_API_KEY: 'key',
        EMBEDDING_MODEL: 'text-embedding-3-small',
        EMBEDDING_DIMENSION: 1536,
      }),
    );

    expect(provider).toBeInstanceOf(OpenAiEmbeddingProvider);
    expect(provider.dimension).toBe(1536);
  });

  it('falls back to the fake provider', () => {
    const provider = createEmbeddingProvider(
      configWith({ EMBEDDING_PROVIDER: 'fake', EMBEDDING_DIMENSION: 8 }),
    );

    expect(provider).toBeInstanceOf(FakeEmbeddingProvider);
    expect(provider.dimension).toBe(8);
  });
});
