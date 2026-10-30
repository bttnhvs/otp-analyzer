import type { PageText } from './pdf-text-extractor.js';

export interface TextChunk {
  pageNumber: number;
  chunkIndex: number; // position in the whole document, 0-based
  content: string;
}

export interface ChunkOptions {
  maxChars: number;
  overlapChars: number;
}

// Sizes are in characters, not tokens: English text averages about 4 characters per token,
// so 3000 characters is roughly 750 tokens (target 500–800, see ARCHITECTURE.md 5.1).
// Counting characters avoids a tokenizer dependency; the exact size does not matter much.
export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  maxChars: 3000,
  overlapChars: 400,
};

// Splits the pages into chunks for embedding.
// - A chunk never spans two pages, so every chunk has exactly one page number to cite.
// - Chunks are cut between lines. Extracted table rows are single lines, so a row is never cut in half.
// - Consecutive chunks of a page overlap by a few lines, so a sentence or table row at a boundary
//   is still found together with its context.
export function chunkPages(
  pages: PageText[],
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
): TextChunk[] {
  const chunks: TextChunk[] = [];
  for (const page of pages) {
    for (const content of chunkText(page.text, options)) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: chunks.length,
        content,
      });
    }
  }
  return chunks;
}

function chunkText(
  text: string,
  { maxChars, overlapChars }: ChunkOptions,
): string[] {
  const lines = text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => splitLongLine(line, maxChars));

  const chunks: string[] = [];
  let start = 0;
  while (start < lines.length) {
    // Take lines while the joined text (lines + newlines between them) still fits.
    // The first line always fits: splitLongLine made every line at most maxChars long.
    let end = start + 1;
    let length = lines[start].length;
    while (end < lines.length && length + 1 + lines[end].length <= maxChars) {
      length += 1 + lines[end].length;
      end++;
    }
    chunks.push(lines.slice(start, end).join('\n'));
    if (end === lines.length) {
      break;
    }

    // Start the next chunk a few lines back for the overlap, but always at least one line
    // further than this chunk started, so the loop moves forward.
    let next = end;
    let overlap = 0;
    while (
      next - 1 > start &&
      overlap + lines[next - 1].length + 1 <= overlapChars
    ) {
      next--;
      overlap += lines[next].length + 1;
    }
    start = next;
  }
  return chunks;
}

// A line longer than a whole chunk (rare: e.g. a paragraph without line breaks) is cut between words.
function splitLongLine(line: string, maxChars: number): string[] {
  if (line.length <= maxChars) {
    return [line];
  }
  const parts: string[] = [];
  let current = '';
  for (let word of line.split(' ')) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      parts.push(current);
    }
    // A single "word" longer than a chunk (e.g. a long URL) is cut by length.
    while (word.length > maxChars) {
      parts.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    current = word;
  }
  if (current) {
    parts.push(current);
  }
  return parts;
}
