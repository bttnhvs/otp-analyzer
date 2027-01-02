import { fuseRankings } from './rank-fusion.js';

describe('fuseRankings', () => {
  it('puts first what several lists have near the top', () => {
    expect(
      fuseRankings([
        ['a', 'b', 'c'],
        ['d', 'b', 'e'],
      ]),
    ).toEqual(['b', 'a', 'd', 'c', 'e']);
  });

  it('keeps the order of a single list', () => {
    expect(fuseRankings([['a', 'b'], []])).toEqual(['a', 'b']);
  });
});
