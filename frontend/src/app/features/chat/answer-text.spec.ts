import type { CitationDto } from '../../core/api/conversations';
import { splitAnswer, withoutMarkers } from './answer-text';

const citation = (marker: number) => ({ marker }) as CitationDto;
const [one, three] = [citation(1), citation(3)];

describe('splitAnswer', () => {
  it('cuts the markers out of the text', () => {
    expect(splitAnswer('ROE was 12.8% [1].\nIt fell.', [one])).toEqual([
      { text: 'ROE was 12.8% ' },
      { citation: one, number: 1 },
      { text: '.\nIt fell.' },
    ]);
  });

  it('makes one marker of each number in a group', () => {
    expect(splitAnswer('It rose [1, 3]', [one, three])).toEqual([
      { text: 'It rose ' },
      { citation: one, number: 1 },
      { citation: three, number: 2 },
      { text: '' },
    ]);
  });

  it('numbers the sources in the order of the list, not by their marker', () => {
    const numbers = splitAnswer('A [21]. B [3]. C [21].', [citation(21), three]).flatMap(
      (segment) => ('number' in segment ? [segment.number] : []),
    );

    expect(numbers).toEqual([1, 2, 1]);
  });

  it('leaves a number without a source as plain text', () => {
    expect(splitAnswer('It rose [7].', [one])).toEqual([{ text: 'It rose [7].' }]);
  });
});

describe('withoutMarkers', () => {
  it('hides whole and half-arrived markers', () => {
    expect(withoutMarkers('ROE was 24.4% [21]. It fell [3, 4')).toBe('ROE was 24.4%. It fell');
  });
});
