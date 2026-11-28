import { OpenAiChatProvider } from './openai-chat-provider.js';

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

  it('passes the abort signal to fetch', async () => {
    respondWithStream(['data: [DONE]\n\n']);
    const controller = new AbortController();

    await collect(provider.stream(messages, controller.signal));
    const { signal } = fetchMock.mock.calls[0][1] as RequestInit;
    controller.abort();

    expect(signal?.aborted).toBe(true);
  });
});
