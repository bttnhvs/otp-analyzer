import { Logger } from '@nestjs/common';
import { OpenAiEmbeddingProvider } from './openai-embedding-provider.js';

describe('OpenAiEmbeddingProvider', () => {
  const provider = new OpenAiEmbeddingProvider({
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'test-key',
    model: 'text-embedding-3-small',
    dimension: 3,
  });
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Tests must never call the paid API, so fetch is replaced.
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function respond(status: number, body: unknown) {
    fetchMock.mockResolvedValue(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
      }),
    );
  }

  it('sends the texts with the model and dimension, and returns vectors in input order', async () => {
    respond(200, {
      data: [
        { index: 1, embedding: [0, 1, 0] },
        { index: 0, embedding: [1, 0, 0] },
      ],
    });

    const vectors = await provider.embed(['first', 'second']);

    expect(vectors).toEqual([
      [1, 0, 0],
      [0, 1, 0],
    ]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/embeddings');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'text-embedding-3-small',
      input: ['first', 'second'],
      dimensions: 3,
    });
  });

  it('calls another OpenAI-compatible API, and reads an index left out for 0', async () => {
    const gemini = new OpenAiEmbeddingProvider({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: 'test-key',
      model: 'gemini-embedding-001',
      dimension: 3,
    });
    // As Gemini answers: the first item has no index.
    respond(200, {
      data: [{ index: 1, embedding: [0, 1, 0] }, { embedding: [1, 0, 0] }],
    });

    const vectors = await gemini.embed(['first', 'second']);

    expect(vectors).toEqual([
      [1, 0, 0],
      [0, 1, 0],
    ]);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/embeddings',
    );
  });

  it('does not call the API for an empty list', async () => {
    expect(await provider.embed([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports the status and reason of a failed request', async () => {
    respond(401, '{"error":{"message":"Incorrect API key provided"}}');

    await expect(provider.embed(['text'])).rejects.toThrow(
      /\(401\).*Incorrect API key provided/,
    );
  });

  it('rejects vectors of the wrong size', async () => {
    respond(200, { data: [{ index: 0, embedding: [1, 0] }] });

    await expect(provider.embed(['text'])).rejects.toThrow('does not match');
  });

  describe('with retries', () => {
    // Records the waits instead of waiting.
    const sleep = vi.fn().mockResolvedValue(undefined);
    const patient = new OpenAiEmbeddingProvider({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test-key',
      model: 'text-embedding-3-small',
      dimension: 3,
      sleep,
    });
    const quota = () =>
      new Response('{"error":{"code":429,"details":[{"retryDelay":"37s"}]}}', {
        status: 429,
      });

    beforeEach(() => {
      sleep.mockClear();
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    it('waits as long as the provider asks, then asks again', async () => {
      fetchMock
        .mockResolvedValueOnce(quota())
        .mockResolvedValueOnce(
          Response.json({ data: [{ index: 0, embedding: [1, 0, 0] }] }),
        );

      expect(await patient.embed(['text'], { retries: 4 })).toEqual([
        [1, 0, 0],
      ]);
      expect(sleep.mock.calls).toEqual([[37_000]]);
    });

    it('does not retry unless asked to, e.g. for a waiting user', async () => {
      fetchMock.mockResolvedValue(quota());

      await expect(patient.embed(['text'])).rejects.toThrow(/\(429\)/);
      expect(sleep).not.toHaveBeenCalled();
    });

    it('does not retry other errors, e.g. a bad key', async () => {
      respond(401, 'bad key');

      await expect(patient.embed(['text'], { retries: 4 })).rejects.toThrow(
        /\(401\)/,
      );
      expect(sleep).not.toHaveBeenCalled();
    });
  });
});
