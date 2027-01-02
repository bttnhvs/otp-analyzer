// Softens the difference between the first places; 60 is the usual value for this method.
const RANK_OFFSET = 60;

// Merges several ranked lists of ids into one (reciprocal rank fusion). A cosine distance and a keyword score
// cannot be added up, but positions can: an id gets 1 / (60 + position) from every list it is in, so what
// several searches found near the top comes first.
export function fuseRankings(rankings: string[][]): string[] {
  const scores = new Map<string, number>();
  for (const ids of rankings) {
    ids.forEach((id, index) => {
      const score = 1 / (RANK_OFFSET + index + 1);
      scores.set(id, (scores.get(id) ?? 0) + score);
    });
  }
  return [...scores.entries()].sort(([, a], [, b]) => b - a).map(([id]) => id);
}
