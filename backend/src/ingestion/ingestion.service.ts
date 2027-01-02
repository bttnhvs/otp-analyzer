import {
  type BeforeApplicationShutdown,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Document } from '../generated/prisma/client.js';
import { EmbeddingProvider } from '../llm/embedding-provider.js';
import { CountryProfitService } from '../metrics/country-profit.service.js';
import { MetricExtractionService } from '../metrics/metric-extraction.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toVectorLiteral } from '../prisma/vector.js';
import { StorageService } from '../storage/storage.service.js';
import { chunkPages } from './chunker.js';
import { NoTextLayerError, PdfTextExtractor } from './pdf-text-extractor.js';

// Chunks sent to the embedding API in one request. Gemini's free tier allows 30,000 tokens per minute,
// so one request must stay below that. A chunk has at most 3,000 characters; the reports' number tables
// come out at about 1.4 characters per token (measured), and even at the worst case of one token per
// character, 8 chunks are at most 24,000 tokens.
const EMBEDDING_BATCH_SIZE = 8;
// Processing runs in the background, so a rate-limited request is retried after a wait.
const EMBEDDING_RETRIES = 4;
// Time allowed for storing all chunks of a document. Prisma's default is 5 seconds: enough next to the
// database, but not for ~130 inserts sent one by one over the internet (e.g. seeding Neon from a laptop).
const STORE_CHUNKS_TIMEOUT_MS = 60_000;
// Time allowed to get a connection for that transaction. Prisma's default is 2 seconds; a free Neon
// database falls asleep while the embeddings are computed, and waking it up can take longer.
const STORE_CHUNKS_MAX_WAIT_MS = 20_000;

// Shown to the user. The technical reason only goes to the server log.
const FAILED_MESSAGE =
  'Processing failed. Please delete and upload the document again.';
const INTERRUPTED_MESSAGE =
  'Processing was interrupted. Please delete and upload the document again.';

// Turns an uploaded document into chunks with embeddings (ARCHITECTURE.md 5.1).
// Runs in the server process: no queue for the MVP.
@Injectable()
export class IngestionService
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly logger = new Logger(IngestionService.name);
  // Jobs that are still running, so a shutdown can wait for them.
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly extractor: PdfTextExtractor,
    private readonly embeddings: EmbeddingProvider,
    private readonly metrics: MetricExtractionService,
    private readonly countryProfit: CountryProfitService,
  ) {}

  // Jobs live only in this process, so after a restart or crash nothing will ever finish documents
  // that were waiting or in progress. Marking them FAILED keeps their status honest (ARCHITECTURE.md 5.1).
  // Runs before the app accepts requests, so no job of this process is running yet.
  // Not filtered by user on purpose: this is maintenance over all documents. Assumes one backend instance.
  async onApplicationBootstrap(): Promise<void> {
    try {
      const { count } = await this.prisma.document.updateMany({
        where: { status: { in: ['UPLOADED', 'PROCESSING'] } },
        data: { status: 'FAILED', errorMessage: INTERRUPTED_MESSAGE },
      });
      if (count > 0) {
        this.logger.warn(`Marked ${count} interrupted document(s) as FAILED`);
      }
    } catch (error) {
      // The app should still start without a database (e.g. for the health check).
      this.logger.error(
        'Could not check for interrupted documents',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // Starts processing in the background and returns at once, so the upload request does not wait.
  // process() never rejects, so nothing is left as an unhandled promise rejection.
  start(documentId: string): void {
    const job: Promise<void> = this.process(documentId).finally(() =>
      this.running.delete(job),
    );
    this.running.add(job);
  }

  // Resolves when every job started so far has finished. Used on shutdown and by the e2e tests.
  async whenIdle(): Promise<void> {
    await Promise.allSettled(this.running);
  }

  // Nest calls this on app.close() before PrismaService disconnects.
  beforeApplicationShutdown(): Promise<void> {
    return this.whenIdle();
  }

  async process(documentId: string): Promise<void> {
    let document: Document;
    try {
      document = await this.prisma.document.update({
        where: { id: documentId },
        data: { status: 'PROCESSING' },
      });

      const stream = this.storage.openReadStream(document.storagePath);
      const file = Buffer.concat((await stream.toArray()) as Buffer[]);
      const pages = await this.extractor.extractPages(file);
      const chunks = chunkPages(pages);
      const vectors = await this.embedInBatches(
        chunks.map((chunk) => chunk.content),
      );

      // One transaction: the document becomes READY together with all of its chunks, or not at all.
      await this.prisma.$transaction(
        [
          // Raw SQL because Prisma cannot write the vector column. The ${} values are sent as
          // query parameters, not pasted into the SQL text, so the content cannot inject SQL.
          ...chunks.map(
            (chunk, i) => this.prisma.$executeRaw`
            INSERT INTO "Chunk" ("id", "documentId", "pageNumber", "chunkIndex", "content", "embedding")
            VALUES (${randomUUID()}, ${documentId}, ${chunk.pageNumber}, ${chunk.chunkIndex},
                    ${chunk.content}, ${toVectorLiteral(vectors[i])}::vector)`,
          ),
          this.prisma.document.update({
            where: { id: documentId },
            data: {
              status: 'READY',
              pageCount: pages.length,
              errorMessage: null,
            },
          }),
        ],
        { timeout: STORE_CHUNKS_TIMEOUT_MS, maxWait: STORE_CHUNKS_MAX_WAIT_MS },
      );
      this.logger.log(
        `Document ${documentId} is ready: ${pages.length} pages, ${chunks.length} chunks`,
      );
    } catch (error) {
      await this.markFailed(documentId, error);
      return;
    }
    await this.extractMetrics(document);
  }

  // After READY, so the document can be searched in the chat while the metrics are extracted
  // (ARCHITECTURE.md 5.1, step 7). The document stays READY even if this fails: its text is fine.
  private async extractMetrics(document: Document): Promise<void> {
    try {
      // First: it needs no model, so it is done at once.
      await this.countryProfit.extract(document);
      await this.metrics.extract(document);
    } catch (error) {
      this.logger.error(
        `Extracting the metrics of document ${document.id} failed`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async embedInBatches(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
      vectors.push(
        ...(await this.embeddings.embed(
          texts.slice(i, i + EMBEDDING_BATCH_SIZE),
          { retries: EMBEDDING_RETRIES },
        )),
      );
    }
    return vectors;
  }

  private async markFailed(documentId: string, error: unknown): Promise<void> {
    this.logger.error(
      `Processing document ${documentId} failed`,
      error instanceof Error ? error.stack : String(error),
    );
    // "no extractable text" is useful to the user; other reasons (API errors…) stay in the log.
    const message =
      error instanceof NoTextLayerError ? error.message : FAILED_MESSAGE;
    try {
      // updateMany instead of update: no error if the user deleted the document in the meantime.
      await this.prisma.document.updateMany({
        where: { id: documentId },
        data: { status: 'FAILED', errorMessage: message },
      });
    } catch (updateError) {
      this.logger.error(
        `Could not mark document ${documentId} as failed`,
        updateError instanceof Error ? updateError.stack : String(updateError),
      );
    }
  }
}
