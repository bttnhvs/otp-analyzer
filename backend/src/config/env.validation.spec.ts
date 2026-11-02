// class-transformer reads decorator metadata; main.ts loads this polyfill for the app.
import 'reflect-metadata';
import { validateEnv } from './env.validation.js';

const required = {
  DATABASE_URL: 'postgresql://otp:otp@localhost:5432/otp_analyzer',
  JWT_SECRET: 'a-test-secret-that-is-at-least-32-characters',
};

describe('validateEnv', () => {
  it('treats empty values as not set and applies the defaults', () => {
    const env = validateEnv({
      ...required,
      EMBEDDING_PROVIDER: '',
      EMBEDDING_DIMENSION: '',
      LLM_PROVIDER: '',
      LLM_CHAT_MODEL: '',
    });

    expect(env.EMBEDDING_PROVIDER).toBe('fake');
    expect(env.EMBEDDING_DIMENSION).toBe(1536);
    expect(env.LLM_PROVIDER).toBe('fake');
    expect(env.LLM_CHAT_MODEL).toBe('gpt-5-mini');
  });

  it('requires an API key for the OpenAI provider', () => {
    expect(() =>
      validateEnv({ ...required, EMBEDDING_PROVIDER: 'openai' }),
    ).toThrow('EMBEDDING_API_KEY');
    expect(
      validateEnv({
        ...required,
        EMBEDDING_PROVIDER: 'openai',
        EMBEDDING_API_KEY: 'key',
      }).EMBEDDING_PROVIDER,
    ).toBe('openai');
  });

  it('requires an API key for the OpenAI chat provider', () => {
    expect(() => validateEnv({ ...required, LLM_PROVIDER: 'openai' })).toThrow(
      'LLM_API_KEY',
    );
    expect(
      validateEnv({ ...required, LLM_PROVIDER: 'openai', LLM_API_KEY: 'key' })
        .LLM_PROVIDER,
    ).toBe('openai');
  });

  it('rejects an embedding dimension above the vector index limit', () => {
    expect(() =>
      validateEnv({ ...required, EMBEDDING_DIMENSION: '3072' }),
    ).toThrow('EMBEDDING_DIMENSION');
  });

  it('still refuses to start without a database URL', () => {
    expect(() => validateEnv({ ...required, DATABASE_URL: '' })).toThrow(
      'DATABASE_URL',
    );
  });
});
