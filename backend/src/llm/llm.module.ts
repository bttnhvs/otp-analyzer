import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatProvider } from './chat-provider.js';
import { EmbeddingProvider } from './embedding-provider.js';
import { FakeChatProvider } from './fake-chat-provider.js';
import { FakeEmbeddingProvider } from './fake-embedding-provider.js';
import { OpenAiChatProvider } from './openai-chat-provider.js';
import { OpenAiEmbeddingProvider } from './openai-embedding-provider.js';

// Picks the implementation named by EMBEDDING_PROVIDER. Exported for the unit test.
export function createEmbeddingProvider(
  config: ConfigService,
): EmbeddingProvider {
  const dimension = config.getOrThrow<number>('EMBEDDING_DIMENSION');
  if (config.getOrThrow<string>('EMBEDDING_PROVIDER') === 'openai') {
    return new OpenAiEmbeddingProvider({
      baseUrl: config.getOrThrow<string>('EMBEDDING_BASE_URL'),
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

// Picks the implementation named by LLM_PROVIDER. Exported for the unit test.
export function createChatProvider(config: ConfigService): ChatProvider {
  if (config.getOrThrow<string>('LLM_PROVIDER') === 'openai') {
    return new OpenAiChatProvider({
      baseUrl: config.getOrThrow<string>('LLM_BASE_URL'),
      apiKey: config.getOrThrow<string>('LLM_API_KEY'),
      model: config.getOrThrow<string>('LLM_CHAT_MODEL'),
    });
  }
  new Logger('LlmModule').warn(
    'Using the fake chat provider: every answer is the same test text. Set LLM_PROVIDER=openai.',
  );
  return new FakeChatProvider();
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
    {
      provide: ChatProvider,
      inject: [ConfigService],
      useFactory: createChatProvider,
    },
  ],
  exports: [EmbeddingProvider, ChatProvider],
})
export class LlmModule {}
