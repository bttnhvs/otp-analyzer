import { Injectable, Logger } from '@nestjs/common';
import type { Document } from '../generated/prisma/client.js';
import type { DocumentType } from '../generated/prisma/enums.js';
import { ChatProvider } from '../llm/chat-provider.js';
import { EmbeddingProvider } from '../llm/embedding-provider.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toVectorLiteral } from '../prisma/vector.js';
import {
  buildExtractionPrompt,
  EXTRACTION_SCHEMA,
  type ExtractionSource,
} from './extraction-prompt.js';
import {
  type ExtractedMetric,
  NOT_FOUND,
  validateExtraction,
} from './extraction-validation.js';
import {
  METRIC_DEFINITIONS,
  METRIC_KEYS,
  type MetricDefinition,
  type MetricKey,
} from './metric-definitions.js';

// Only these report the metrics of SPEC.md 5.4 for a clear period (ARCHITECTURE.md 5.1, step 6).
const EXTRACTED_TYPES: DocumentType[] = ['QUARTERLY_REPORT', 'ANNUAL_REPORT'];

// Excerpts sent to the model per metric. A metric is usually in a summary table and repeated in the text,
// so a few of the most similar chunks are enough, and the prompt stays small.
const SOURCES_PER_METRIC = 6;

// Extracts the metrics of one document and stores them with their evidence (ARCHITECTURE.md 5.3).
@Injectable()
export class MetricExtractionService {
  private readonly logger = new Logger(MetricExtractionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingProvider,
    private readonly chat: ChatProvider,
  ) {}

  // Never throws for one metric: a failed model call or a rejected answer is stored as missing
  // and logged, so one bad answer (or a busy model) does not cost the other metrics.
  // keys: only these metrics; the others keep their stored values.
  async extract(
    document: Document,
    keys: readonly MetricKey[] = METRIC_KEYS,
  ): Promise<void> {
    if (!EXTRACTED_TYPES.includes(document.type)) {
      return;
    }
    // A value the user corrected is kept when the extraction runs again (SPEC.md 5.4).
    const edited = await this.prisma.metricValue.findMany({
      where: { documentId: document.id, manuallyEdited: true },
      select: { key: true },
    });
    const editedKeys = new Set(edited.map(({ key }) => key));
    // One metric after the other, not in parallel: a free-tier model allows only a few requests per minute.
    for (const definition of METRIC_DEFINITIONS) {
      if (!keys.includes(definition.key) || editedKeys.has(definition.key)) {
        continue;
      }
      const metric = await this.extractOne(document, definition);
      await this.prisma.metricValue.upsert({
        where: {
          documentId_key: { documentId: document.id, key: definition.key },
        },
        create: {
          documentId: document.id,
          key: definition.key,
          unit: definition.unit,
          ...metric,
        },
        update: { unit: definition.unit, ...metric },
      });
    }
  }

  // Runs the extraction again on all of a user's processed reports, e.g. after the prompt was improved
  // or a metric was added (`npm run extract:metrics`). Returns how many metrics were found per report.
  async extractForUser(
    userId: string,
    keys: readonly MetricKey[] = METRIC_KEYS,
  ): Promise<{ title: string; found: number }[]> {
    const documents = await this.prisma.document.findMany({
      where: { userId, status: 'READY', type: { in: EXTRACTED_TYPES } },
      orderBy: [{ periodYear: 'asc' }, { periodQuarter: 'asc' }],
    });
    const results: { title: string; found: number }[] = [];
    for (const document of documents) {
      this.logger.log(`Extracting the metrics of ${document.title}…`);
      await this.extract(document, keys);
      const found = await this.prisma.metricValue.count({
        where: { documentId: document.id, value: { not: null } },
      });
      results.push({ title: document.title, found });
    }
    return results;
  }

  private async extractOne(
    document: Document,
    definition: MetricDefinition,
  ): Promise<ExtractedMetric> {
    try {
      const sources = await this.findSources(document.id, definition);
      if (sources.length === 0) {
        return NOT_FOUND;
      }
      const answer = await this.chat.completeJson(
        buildExtractionPrompt(definition, document, sources),
        EXTRACTION_SCHEMA,
      );
      const result = validateExtraction(answer, definition, sources);
      if (!result.ok) {
        // The answer is logged too: it shows what to improve in the prompt or the checks.
        this.logger.warn(
          `${definition.key} of document ${document.id} rejected: ${result.reason}; answer: ${JSON.stringify(answer).slice(0, 300)}`,
        );
        return NOT_FOUND;
      }
      return result.metric;
    } catch (error) {
      this.logger.error(
        `Extracting ${definition.key} of document ${document.id} failed`,
        error instanceof Error ? error.stack : String(error),
      );
      return NOT_FOUND;
    }
  }

  // The excerpts the model reads. No user filter needed: the document id comes from the ingestion job,
  // not from a request.
  private async findSources(
    documentId: string,
    definition: MetricDefinition,
  ): Promise<ExtractionSource[]> {
    // OTP's reports show the group's tables first, then the same tables for each subsidiary. A similarity
    // search cannot tell them apart, so the first chunk with the metric's row label is used if there is one.
    // Only one: the 2024 reports repeat the table with an older methodology, and the model mixed them up.
    const table = await this.prisma.chunk.findFirst({
      where: { documentId, content: { contains: definition.rowLabel } },
      orderBy: { chunkIndex: 'asc' },
      select: { pageNumber: true, content: true },
    });
    return table ? [table] : this.findSimilarChunks(documentId, definition);
  }

  // Fallback for a report with other labels, e.g. a Hungarian one: the chunks of this document
  // most similar to the metric's names and basis.
  private async findSimilarChunks(
    documentId: string,
    definition: MetricDefinition,
  ): Promise<ExtractionSource[]> {
    const query = `${definition.names.en} ${definition.names.hu} ${definition.basis}`;
    // Runs in the background right after the document's own embeddings, so the rate limit can be hit.
    const [vector] = await this.embeddings.embed([query], { retries: 4 });
    const [, sources] = await this.prisma.$transaction([
      // As in RetrievalService: the WHERE runs after the HNSW index scan, so keep scanning until
      // enough chunks of this document are found.
      this.prisma.$executeRaw`SET LOCAL hnsw.iterative_scan = strict_order`,
      this.prisma.$queryRaw<ExtractionSource[]>`
        SELECT "pageNumber", content
        FROM "Chunk"
        WHERE "documentId" = ${documentId}
        ORDER BY embedding <=> ${toVectorLiteral(vector)}::vector
        LIMIT ${SOURCES_PER_METRIC}`,
    ]);
    return sources;
  }
}
