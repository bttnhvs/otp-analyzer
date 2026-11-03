export interface SseEvent {
  event: string;
  data: string;
}

// Turns the text of a Server-Sent Events response into events. Text arrives in network chunks that can
// end anywhere, even mid-line, so the unfinished part is kept until the next push().
// Only the "event:" and "data:" fields are read: that is all the backend sends.
export class SseParser {
  private buffer = '';

  push(text: string): SseEvent[] {
    this.buffer += text;
    // Events are separated by a blank line.
    const blocks = this.buffer.split('\n\n');
    this.buffer = blocks.pop() ?? '';
    return blocks.map(parseBlock).filter((event) => event !== null);
  }
}

function parseBlock(block: string): SseEvent | null {
  let event = 'message'; // the SSE default when no "event:" line is given
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) {
      event = line.slice('event:'.length).trim();
    } else if (line.startsWith('data:')) {
      data.push(line.slice('data:'.length).trimStart());
    }
  }
  return data.length > 0 ? { event, data: data.join('\n') } : null;
}
