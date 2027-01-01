import type { CitationDto } from '../../core/api/conversations';
import { splitAnswer } from './answer-text';

const citation = (marker: number) => ({ marker }) as CitationDto;
const [one, three] = [citation(1), citation(3)];

describe('splitAnswer', () => {
  it('cuts the markers out of the text', () => {
    expect(splitAnswer('ROE was 12.8% [1].\nIt fell.', [one])).toEqual([
      { text: 'ROE was 12.8% ' },
      { citation: one },
      { text: '.\nIt fell.' },
    ]);
  });

  it('makes one marker of each number in a group', () => {
    expect(splitAnswer('It rose [1, 3]', [one, three])).toEqual([
      { text: 'It rose ' },
      { citation: one },
      { citation: three },
      { text: '' },
    ]);
  });

  it('leaves a number without a source as plain text', () => {
    expect(splitAnswer('It rose [7].', [one])).toEqual([{ text: 'It rose [7].' }]);
  });
});
