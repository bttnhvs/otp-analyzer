import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingProvider } from './embedding-provider.js';
import { FakeEmbeddingProvider } from './fake-embedding-provider.js';
import { OpenAiEmbeddingProvider } from './openai-embedding-provider.js';

// Picks the implementation named by EMBEDDING_PROVIDER. Exported for the unit test.
export function createEmbeddingProvider(
  config: ConfigService,
): EmbeddingProvider {
  const dimension = config.getOrThrow<number>('EMBEDDING_DIMENSION');
  if (config.getOrThrow<string>('EMBEDDING_PROVIDER') === 'openai') {
    return new OpenAiEmbeddingProvider({
      apiKey: config.getOrThrow<string>('EMBEDDING_API_KEY'),
      model: config.getOrThrow<string>('EMBEDDING_MODEL'),
      dimension,
    });
  }
  new Logger('LlmModule').warn(
    'Using the fake embedding provider: search results will not be meaningful. Set EMBEDDING_PROVIDER=openai.',
  );
  return new FakeEmbeddingProvider(dimension);
}

// The only place that knows which AI vendor is used. Other modules inject the provider classes.
@Module({
  providers: [
    {
      // A factory provider: Nest calls the function once at startup and shares the result.
      provide: EmbeddingProvider,
      inject: [ConfigService],
      useFactory: createEmbeddingProvider,
    },
  ],
  exports: [EmbeddingProvider],
})
export class LlmModule {}
