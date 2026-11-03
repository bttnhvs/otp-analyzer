import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { lastValueFrom, toArray } from 'rxjs';
import { AuthStore } from '../auth/auth-store';
import { ChatStreamApi, ChatStreamError, type ChatStreamEvent } from './chat-stream';

describe('ChatStreamApi', () => {
  let api: ChatStreamApi;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token-1',
      user: { id: 'user-1', email: 'anna@example.com', isDemo: false },
    });
    api = TestBed.inject(ChatStreamApi);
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
    fetchMock.mockResolvedValue(
      new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    );
  }

  function collect(): Promise<ChatStreamEvent[]> {
    return lastValueFrom(api.send('conv-1', 'What was the margin?').pipe(toArray()));
  }

  const citation = {
    marker: 1,
    documentId: 'doc-1',
    title: 'Q1 2026 report',
    periodYear: 2026,
    periodQuarter: 1,
    pageNumber: 12,
    snippet: 'Net interest margin 4.1%',
  };

  it('posts the question with the token and emits the stream events', async () => {
    respondWithStream([
      'event: token\ndata: {"text":"The margin"}\n\nevent: tok',
      'en\ndata: {"text":" was 4.1% [1]."}\n\n',
      `event: citations\ndata: ${JSON.stringify([citation])}\n\n`,
      'event: done\ndata: {"messageId":"msg-1"}\n\n',
    ]);

    const events = await collect();

    expect(events).toEqual([
      { type: 'token', text: 'The margin' },
      { type: 'token', text: ' was 4.1% [1].' },
      { type: 'citations', citations: [citation] },
      { type: 'done', messageId: 'msg-1' },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/conversations/conv-1/messages');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-1' });
    expect(JSON.parse(init.body as string)).toEqual({ content: 'What was the margin?' });
  });

  it('fails with the message of an error event', async () => {
    respondWithStream([
      'event: token\ndata: {"text":"The"}\n\n',
      'event: error\ndata: {"message":"The answer could not be generated. Please try again."}\n\n',
    ]);

    await expect(collect()).rejects.toThrow(
      new ChatStreamError('The answer could not be generated. Please try again.'),
    );
  });

  it('fails when the stream ends before the done event', async () => {
    respondWithStream(['event: token\ndata: {"text":"The margin"}\n\n']);

    await expect(collect()).rejects.toThrow(
      new ChatStreamError(
        'The connection was interrupted before the answer finished. Please try again.',
      ),
    );
  });

  it('fails when the connection breaks mid-stream', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('event: token\ndata: {"text":"The"}\n\n'));
        controller.error(new TypeError('network error'));
      },
    });
    fetchMock.mockResolvedValue(new Response(body, { status: 200 }));

    await expect(collect()).rejects.toThrow(/connection was interrupted/);
  });

  it('fails with the API error message of a rejected request', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 404, message: 'Conversation not found' }), {
        status: 404,
      }),
    );

    await expect(collect()).rejects.toThrow('Conversation not found');
  });

  it('logs out and goes to the login page on 401', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));

    await expect(collect()).rejects.toThrow(ChatStreamError);
    expect(TestBed.inject(AuthStore).isLoggedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('aborts the request when the subscriber unsubscribes', () => {
    fetchMock.mockReturnValue(new Promise(() => undefined)); // never answers

    const subscription = api.send('conv-1', 'Hello?').subscribe();
    subscription.unsubscribe();

    const { signal } = fetchMock.mock.calls[0][1] as RequestInit;
    expect(signal?.aborted).toBe(true);
  });
});
