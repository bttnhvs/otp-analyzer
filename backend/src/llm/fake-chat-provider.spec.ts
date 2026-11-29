import { FAKE_ANSWER, FakeChatProvider } from './fake-chat-provider.js';

describe('FakeChatProvider', () => {
  async function collect(stream: AsyncIterable<string>): Promise<string[]> {
    const pieces: string[] = [];
    for await (const piece of stream) pieces.push(piece);
    return pieces;
  }

  it('streams the fixed answer in several pieces', async () => {
    const pieces = await collect(new FakeChatProvider().stream([]));

    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join('')).toBe(FAKE_ANSWER);
  });

  it('can stream a custom answer', async () => {
    const pieces = await collect(new FakeChatProvider('Not found.').stream([]));

    expect(pieces).toEqual(['Not', ' found.']);
  });

  it('returns null as JSON by default, or the given value', async () => {
    const schema = { name: 'metric', schema: {} };

    expect(await new FakeChatProvider().completeJson([], schema)).toBeNull();
    expect(
      await new FakeChatProvider(undefined, { value: 4.1 }).completeJson(
        [],
        schema,
      ),
    ).toEqual({ value: 4.1 });
  });

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController();
    const pieces: string[] = [];

    await expect(async () => {
      for await (const piece of new FakeChatProvider().stream(
        [],
        controller.signal,
      )) {
        pieces.push(piece);
        controller.abort();
      }
    }).rejects.toThrow();
    expect(pieces).toHaveLength(1);
  });
});
