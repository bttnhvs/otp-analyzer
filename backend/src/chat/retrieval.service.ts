import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { DocumentType } from '../generated/prisma/enums.js';
import { EmbeddingProvider } from '../llm/embedding-provider.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toVectorLiteral } from '../prisma/vector.js';
import { fuseRankings } from './rank-fusion.js';
import {
  addEnglishTerms,
  findQuarters,
  type Quarter,
  withoutNumbers,
} from './search-question.js';

// Chunks per question (ARCHITECTURE.md 5.2). Enough context for a comparison across a few periods,
// small enough to keep the prompt cheap. With 8, the group's own table could be pushed out by the
// similar tables of its subsidiaries.
export const DEFAULT_TOP_K = 12;

// How many chunks each search puts on its list before the lists are merged.
const CANDIDATES = 50;

// Optional filters the user can set before asking (SPEC.md 5.3). The year range is inclusive.
export interface RetrievalFilters {
  type?: DocumentType;
  fromYear?: number;
  toYear?: number;
}

// A chunk with the document data needed for the prompt label and the citation.
export interface RetrievedChunk {
  id: string;
  content: string;
  pageNumber: number;
  documentId: string;
  title: string;
  periodYear: number;
  periodQuarter: number | null;
}

// Finds the chunks that answer a question, only in the user's READY documents. Hybrid search: a search by
// meaning (vectors) and one by words (full text) each make a list, and the lists are merged. Vectors find
// other wordings of the same thing; words find exact names and abbreviations such as "MREL".
@Injectable()
export class RetrievalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingProvider,
  ) {}

  async search(
    userId: string,
    question: string,
    filters: RetrievalFilters = {},
    topK = DEFAULT_TOP_K,
  ): Promise<RetrievedChunk[]> {
    const text = addEnglishTerms(question);
    const [vector] = await this.embeddings.embed([text]);

    const everything = documentScope(userId, filters);
    const searches = [
      this.searchByMeaning(vector, everything),
      this.searchByWords(text, everything),
    ];
    // A chunk's text rarely says which quarter it is about, so the reports of the quarters named in the
    // question get lists of their own. The other reports stay in: they may explain the change.
    const quarters = findQuarters(question);
    if (quarters.length > 0) {
      const named = documentScope(userId, filters, quarters);
      searches.push(
        this.searchByMeaning(vector, named),
        this.searchByWords(text, named),
      );
    }
    const ids = fuseRankings(await Promise.all(searches)).slice(0, topK);
    return this.loadChunks(ids);
  }

  private async searchByMeaning(
    vector: number[],
    scope: Prisma.Sql,
  ): Promise<string[]> {
    // Both statements run in one transaction, so SET LOCAL only affects this search.
    const [, rows] = await this.prisma.$transaction([
      // The HNSW index returns about 40 nearest chunks of all users, and the WHERE filters run after it.
      // With many users that could leave too few (or zero) chunks for this user.
      // Iterative scan (pgvector 0.8) keeps reading the index until enough rows pass the filters.
      this.prisma.$executeRaw`SET LOCAL hnsw.iterative_scan = strict_order`,
      // <=> is cosine distance: smaller means more similar.
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT c.id
        FROM "Chunk" c
        JOIN "Document" d ON d.id = c."documentId"
        WHERE ${scope}
        ORDER BY c.embedding <=> ${toVectorLiteral(vector)}::vector
        LIMIT ${CANDIDATES}`,
    ]);
    return rows.map(({ id }) => id);
  }

  // A chunk scores for every word of the question it contains: more when the word is frequent in the chunk
  // (ts_rank), and much more when few chunks have it (ln), so "MREL" counts and "group" hardly does.
  private async searchByWords(
    text: string,
    scope: Prisma.Sql,
  ): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH chunks AS MATERIALIZED (
        SELECT c.id, c."searchWords" AS words
        FROM "Chunk" c
        JOIN "Document" d ON d.id = c."documentId"
        WHERE ${scope}
      ),
      -- to_tsvector drops words like "the" and keeps the stem of the rest, as in the searchWords column.
      terms AS (
        SELECT quote_literal(word)::tsquery AS term
        FROM unnest(tsvector_to_array(to_tsvector('english', ${withoutNumbers(text)}))) AS word
      ),
      matches AS (
        SELECT chunks.id, ts_rank(chunks.words, terms.term) AS rank,
               count(*) OVER (PARTITION BY terms.term) AS chunks_with_term
        FROM terms
        JOIN chunks ON chunks.words @@ terms.term
      )
      SELECT id
      FROM matches
      GROUP BY id
      ORDER BY sum(rank * ln(1 + (SELECT count(*) FROM chunks)::float / chunks_with_term)) DESC, id
      LIMIT ${CANDIDATES}`;
    return rows.map(({ id }) => id);
  }

  // The chunks in the order of the ids.
  private async loadChunks(ids: string[]): Promise<RetrievedChunk[]> {
    const chunks = await this.prisma.chunk.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        content: true,
        pageNumber: true,
        documentId: true,
        document: {
          select: { title: true, periodYear: true, periodQuarter: true },
        },
      },
    });
    const byId = new Map(
      chunks.map(({ document, ...chunk }) => [
        chunk.id,
        { ...chunk, ...document },
      ]),
    );
    return ids.flatMap((id) => byId.get(id) ?? []);
  }
}

// The documents a search may read, as the WHERE condition of a query where "d" is the Document table.
// Prisma.sql keeps the values as parameters, so nothing from the user becomes part of the SQL text.
function documentScope(
  userId: string,
  filters: RetrievalFilters,
  quarters: Quarter[] = [],
): Prisma.Sql {
  const conditions = [
    Prisma.sql`d."userId" = ${userId}`,
    Prisma.sql`d.status = 'READY'`,
  ];
  if (filters.type) {
    conditions.push(Prisma.sql`d.type = ${filters.type}::"DocumentType"`);
  }
  if (filters.fromYear) {
    conditions.push(Prisma.sql`d."periodYear" >= ${filters.fromYear}`);
  }
  if (filters.toYear) {
    conditions.push(Prisma.sql`d."periodYear" <= ${filters.toYear}`);
  }
  if (quarters.length > 0) {
    const pairs = quarters.map(
      ({ year, quarter }) => Prisma.sql`(${year}::int, ${quarter}::int)`,
    );
    conditions.push(
      Prisma.sql`(d."periodYear", d."periodQuarter") IN (${Prisma.join(pairs)})`,
    );
  }
  return Prisma.join(conditions, ' AND ');
}
