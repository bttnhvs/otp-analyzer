import { Injectable } from '@nestjs/common';
import type { DocumentType } from '../generated/prisma/enums.js';
import { EmbeddingProvider } from '../llm/embedding-provider.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toVectorLiteral } from '../prisma/vector.js';

// Chunks per question (ARCHITECTURE.md 5.2). Enough context for a comparison across a few periods,
// small enough to keep the prompt cheap. With 8, the group's own table could be pushed out by the
// similar tables of its subsidiaries.
export const DEFAULT_TOP_K = 12;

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

// Finds the chunks most similar to a question, only in the user's READY documents.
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
    const [vector] = await this.embeddings.embed([question]);
    const type = filters.type ?? null;
    const fromYear = filters.fromYear ?? null;
    const toYear = filters.toYear ?? null;

    // Both statements run in one transaction, so SET LOCAL only affects this search.
    const [, chunks] = await this.prisma.$transaction([
      // The HNSW index returns about 40 nearest chunks of all users, and the WHERE filters run after it.
      // With many users that could leave fewer than topK (or zero) chunks for this user.
      // Iterative scan (pgvector 0.8) keeps reading the index until enough rows pass the filters.
      this.prisma.$executeRaw`SET LOCAL hnsw.iterative_scan = strict_order`,
      // "$x IS NULL OR ..." makes an unset filter match everything, so the SQL text stays fixed.
      // <=> is cosine distance: smaller means more similar.
      this.prisma.$queryRaw<RetrievedChunk[]>`
        SELECT c.id, c.content, c."pageNumber", d.id AS "documentId", d.title,
               d."periodYear", d."periodQuarter"
        FROM "Chunk" c
        JOIN "Document" d ON d.id = c."documentId"
        WHERE d."userId" = ${userId}
          AND d.status = 'READY'
          AND (${type}::"DocumentType" IS NULL OR d.type = ${type}::"DocumentType")
          AND (${fromYear}::int IS NULL OR d."periodYear" >= ${fromYear}::int)
          AND (${toYear}::int IS NULL OR d."periodYear" <= ${toYear}::int)
        ORDER BY c.embedding <=> ${toVectorLiteral(vector)}::vector
        LIMIT ${topK}`,
    ]);
    return chunks;
  }
}
