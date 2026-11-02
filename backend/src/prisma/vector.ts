// pgvector's text format is the same as a JSON array: [0.1,0.2,...]
// Send it as a query parameter and cast it in SQL: ${toVectorLiteral(v)}::vector
export function toVectorLiteral(vector: number[]): string {
  return JSON.stringify(vector);
}
