import { Logger } from '@nestjs/common';
import { OpenAiChatProvider, retryDelayMs } from './openai-chat-provider.js';

describe('OpenAiChatProvider', () => {
  const provider = new OpenAiChatProvider({
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'test-key',
    model: 'gpt-5-mini',
  });
  const messages = [{ role: 'user' as const, content: 'Hello' }];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Tests must never call the paid API, so fetch is replaced.
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // A streamed response that arrives in the given network chunks.
  function respondWithStream(chunks: string[]) {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
    fetchMock.mockResolvedValue(new Response(body, { status: 200 }));
  }

  function event(content: string | null) {
    return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
  }

  async function collect(stream: AsyncIterable<string>): Promise<string[]> {
    const pieces: string[] = [];
    for await (const piece of stream) pieces.push(piece);
    return pieces;
  }

  it('calls a compatible API at the configured base URL', async () => {
    const gemini = new OpenAiChatProvider({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: 'test-key',
      model: 'gemini-flash',
    });
    respondWithStream(['data: [DONE]\n\n']);

    await collect(gemini.stream(messages));

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
  });

  it('sends the model and messages with stream: true', async () => {
    respondWithStream(['data: [DONE]\n\n']);

    await collect(provider.stream(messages));

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'gpt-5-mini',
      messages,
      stream: true,
    });
  });

  it('yields the text pieces and stops at [DONE]', async () => {
    respondWithStream([
      event(null), // the first event only carries the role
      event('Net interest'),
      event(' margin [1].'),
      'data: [DONE]\n\n',
      event('never read'),
    ]);

    expect(await collect(provider.stream(messages))).toEqual([
      'Net interest',
      ' margin [1].',
    ]);
  });

  it('handles events split across network chunks', async () => {
    const whole = event('Hello') + event(' world') + 'data: [DONE]\n\n';
    respondWithStream([whole.slice(0, 7), whole.slice(7, 40), whole.slice(40)]);

    expect(await collect(provider.stream(messages))).toEqual([
      'Hello',
      ' world',
    ]);
  });

  it('reports the status and reason of a failed request', async () => {
    fetchMock.mockResolvedValue(
      new Response('{"error":{"message":"Rate limit reached"}}', {
        status: 429,
      }),
    );

    await expect(collect(provider.stream(messages))).rejects.toThrow(
      /\(429\).*Rate limit reached/,
    );
  });

  describe('completeJson', () => {
    const schema = {
      name: 'metric',
      schema: { type: 'object', properties: { value: { type: 'number' } } },
    };

    function respondWithContent(content: string) {
      fetchMock.mockResolvedValue(answer(content));
    }

    function answer(content: string) {
      return Response.json({ choices: [{ message: { content } }] });
    }

    // Records the waits instead of waiting.
    const sleep = vi.fn().mockResolvedValue(undefined);
    const patient = new OpenAiChatProvider({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test-key',
      model: 'gpt-5-mini',
      sleep,
    });

    beforeEach(() => {
      sleep.mockClear();
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    it('asks for JSON that follows the schema, without streaming', async () => {
      respondWithContent('{"value":4.1}');

      await provider.completeJson(messages, schema);

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.openai.com/v1/chat/completions');
      expect(JSON.parse(init.body as string)).toEqual({
        model: 'gpt-5-mini',
        messages,
        response_format: { type: 'json_schema', json_schema: schema },
      });
    });

    it('returns the parsed answer', async () => {
      respondWithContent('{"value":4.1}');

      expect(await provider.completeJson(messages, schema)).toEqual({
        value: 4.1,
      });
    });

    it('fails on an answer that is not JSON', async () => {
      respondWithContent('The value is 4.1');

      await expect(provider.completeJson(messages, schema)).rejects.toThrow(
        /invalid JSON: The value is 4.1/,
      );
    });

    it('waits and asks again when the provider is busy or rate-limited', async () => {
      fetchMock
        .mockResolvedValueOnce(new Response('busy', { status: 503 }))
        .mockResolvedValueOnce(new Response('quota', { status: 429 }))
        .mockResolvedValueOnce(answer('{"value":4.1}'));

      expect(await patient.completeJson(messages, schema)).toEqual({
        value: 4.1,
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([5_000, 15_000]);
    });

    it('gives up after four retries with the last error', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(
          new Response('{"error":{"message":"high demand"}}', { status: 503 }),
        ),
      );

      await expect(patient.completeJson(messages, schema)).rejects.toThrow(
        /\(503\).*high demand/,
      );
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });

    it('does not retry other errors, e.g. a bad key', async () => {
      fetchMock.mockResolvedValue(new Response('bad key', { status: 401 }));

      await expect(patient.completeJson(messages, schema)).rejects.toThrow(
        /\(401\)/,
      );
      expect(sleep).not.toHaveBeenCalled();
    });
  });

  it('does not retry a streamed chat answer: the user is waiting', async () => {
    fetchMock.mockResolvedValue(new Response('busy', { status: 503 }));

    await expect(collect(provider.stream(messages))).rejects.toThrow(/\(503\)/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe('retryDelayMs', () => {
    it("uses the provider's hint: Retry-After or Gemini's retryDelay", () => {
      const withHeader = new Response('', { headers: { 'Retry-After': '12' } });
      expect(retryDelayMs(withHeader, '', 0)).toBe(12_000);
      expect(retryDelayMs(new Response(''), '{"retryDelay": "37s"}', 0)).toBe(
        37_000,
      );
    });

    it('otherwise waits longer and longer, up to a minute', () => {
      const plain = new Response('');
      expect([0, 1, 2, 3, 4].map((n) => retryDelayMs(plain, '', n))).toEqual([
        5_000, 15_000, 30_000, 60_000, 60_000,
      ]);
    });

    it('never waits more than 90 seconds', () => {
      const header = new Response('', { headers: { 'Retry-After': '600' } });
      expect(retryDelayMs(header, '', 0)).toBe(90_000);
    });
  });

  it('passes the abort signal to fetch', async () => {
    respondWithStream(['data: [DONE]\n\n']);
    const controller = new AbortController();

    await collect(provider.stream(messages, controller.signal));
    const { signal } = fetchMock.mock.calls[0][1] as RequestInit;
    controller.abort();

    expect(signal?.aborted).toBe(true);
  });
});
