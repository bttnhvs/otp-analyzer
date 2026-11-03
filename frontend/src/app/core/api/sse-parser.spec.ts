import { SseParser } from './sse-parser';

describe('SseParser', () => {
  it('parses complete events', () => {
    const parser = new SseParser();

    expect(
      parser.push('event: token\ndata: {"text":"Hi"}\n\nevent: done\ndata: {"messageId":"m1"}\n\n'),
    ).toEqual([
      { event: 'token', data: '{"text":"Hi"}' },
      { event: 'done', data: '{"messageId":"m1"}' },
    ]);
  });

  it('keeps an unfinished event until the rest arrives', () => {
    const parser = new SseParser();

    expect(parser.push('event: tok')).toEqual([]);
    expect(parser.push('en\ndata: {"text":')).toEqual([]);
    expect(parser.push('"Hi"}\n')).toEqual([]);
    expect(parser.push('\n')).toEqual([{ event: 'token', data: '{"text":"Hi"}' }]);
  });

  it('uses the default event name and skips blocks without data', () => {
    const parser = new SseParser();

    expect(parser.push(': comment\n\ndata: plain\n\n')).toEqual([
      { event: 'message', data: 'plain' },
    ]);
  });
});
