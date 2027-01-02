import { Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { EmbeddingProvider } from '../llm/embedding-provider.js';
import type { CountryProfitService } from '../metrics/country-profit.service.js';
import type { MetricExtractionService } from '../metrics/metric-extraction.service.js';
import { FakeEmbeddingProvider } from '../llm/fake-embedding-provider.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { IngestionService } from './ingestion.service.js';
import type { PageText, PdfTextExtractor } from './pdf-text-extractor.js';
import { NoTextLayerError } from './pdf-text-extractor.js';

describe('IngestionService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  let prisma: {
    document: {
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    $executeRaw: ReturnType<typeof vi.fn>;
    $transaction: ReturnType<typeof vi.fn>;
  };
  let extractor: { extractPages: ReturnType<typeof vi.fn> };
  let embeddings: EmbeddingProvider;
  let metrics: { extract: ReturnType<typeof vi.fn> };
  let service: IngestionService;

  beforeEach(() => {
    // The failure cases log errors on purpose; keep the test output clean.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    prisma = {
      document: {
        update: vi.fn(({ data }) =>
          Promise.resolve({ id: 'doc-1', storagePath: 'stored.pdf', ...data }),
        ),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      // Called as a tagged template: (sql parts, ...values). Returns the values to inspect them.
      $executeRaw: vi.fn(
        (_sql: TemplateStringsArray, ...values: unknown[]) => ({
          values,
        }),
      ),
      $transaction: vi.fn().mockResolvedValue([]),
    };
    const storage = {
      openReadStream: vi.fn(() => Readable.from([Buffer.from('%PDF-1.7')])),
    };
    extractor = { extractPages: vi.fn() };
    embeddings = new FakeEmbeddingProvider(4);
    metrics = { extract: vi.fn().mockResolvedValue(undefined) };
    service = new IngestionService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      extractor as unknown as PdfTextExtractor,
      embeddings,
      metrics as unknown as MetricExtractionService,
      {
        extract: vi.fn().mockResolvedValue(0),
      } as unknown as CountryProfitService,
    );
  });

  function pages(count: number): PageText[] {
    return Array.from({ length: count }, (_, i) => ({
      pageNumber: i + 1,
      text: `Text of page ${i + 1}`,
    }));
  }

  it('stores the chunks with embeddings and marks the document READY', async () => {
    extractor.extractPages.mockResolvedValue(pages(2));

    await service.process('doc-1');

    expect(prisma.document.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'doc-1' },
      data: { status: 'PROCESSING' },
    });
    const [operations, options] = prisma.$transaction.mock.calls[0] as [
      unknown[],
      unknown,
    ];
    expect(operations).toHaveLength(3); // 2 chunk inserts + the status update
    // More than Prisma's defaults: a remote database is slower, and a sleeping one must wake up first.
    expect(options).toEqual({ timeout: 60_000, maxWait: 20_000 });
    const firstInsert = prisma.$executeRaw.mock.results[0].value as {
      values: unknown[];
    };
    // values: id, documentId, pageNumber, chunkIndex, content, embedding
    expect(firstInsert.values.slice(1, 5)).toEqual([
      'doc-1',
      1,
      0,
      'Text of page 1',
    ]);
    expect(JSON.parse(firstInsert.values[5] as string)).toHaveLength(4);
    expect(prisma.document.update).toHaveBeenLastCalledWith({
      where: { id: 'doc-1' },
      data: { status: 'READY', pageCount: 2, errorMessage: null },
    });
  });

  it('embeds the chunks in batches', async () => {
    extractor.extractPages.mockResolvedValue(pages(130));
    const embed = vi.spyOn(embeddings, 'embed');

    await service.process('doc-1');

    expect(embed.mock.calls.map(([texts]) => texts.length)).toEqual([
      ...Array<number>(16).fill(8),
      2,
    ]);
    // Processing runs in the background, so a rate-limited request is retried.
    expect(embed.mock.calls[0][1]).toEqual({ retries: 4 });
  });

  it('marks a PDF without a text layer as FAILED with the reason', async () => {
    extractor.extractPages.mockRejectedValue(new NoTextLayerError());

    await service.process('doc-1');

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.document.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
      data: { status: 'FAILED', errorMessage: 'no extractable text' },
    });
  });

  it('stores no chunks and hides the technical reason when embedding fails', async () => {
    extractor.extractPages.mockResolvedValue(pages(1));
    vi.spyOn(embeddings, 'embed').mockRejectedValue(
      new Error('OpenAI embeddings request failed (429): rate limit'),
    );

    await service.process('doc-1');

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.document.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
      data: {
        status: 'FAILED',
        errorMessage:
          'Processing failed. Please delete and upload the document again.',
      },
    });
  });

  describe('metric extraction', () => {
    it('runs after the document is READY', async () => {
      extractor.extractPages.mockResolvedValue(pages(1));
      metrics.extract.mockImplementation(() => {
        expect(prisma.$transaction).toHaveBeenCalled();
        return Promise.resolve();
      });

      await service.process('doc-1');

      expect(metrics.extract).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'doc-1' }),
      );
    });

    it('leaves the document READY when the extraction fails', async () => {
      extractor.extractPages.mockResolvedValue(pages(1));
      metrics.extract.mockRejectedValue(new Error('database is gone'));

      await service.process('doc-1');

      expect(prisma.document.updateMany).not.toHaveBeenCalled();
    });

    it('does not run for a document that failed', async () => {
      extractor.extractPages.mockRejectedValue(new NoTextLayerError());

      await service.process('doc-1');

      expect(metrics.extract).not.toHaveBeenCalled();
    });
  });

  describe('on startup', () => {
    it('marks documents left waiting or in progress as FAILED', async () => {
      prisma.document.updateMany.mockResolvedValue({ count: 2 });

      await service.onApplicationBootstrap();

      expect(prisma.document.updateMany).toHaveBeenCalledWith({
        where: { status: { in: ['UPLOADED', 'PROCESSING'] } },
        data: {
          status: 'FAILED',
          errorMessage:
            'Processing was interrupted. Please delete and upload the document again.',
        },
      });
    });

    it('does not stop the app from starting when the database is down', async () => {
      prisma.document.updateMany.mockRejectedValue(
        new Error('connection refused'),
      );

      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    });
  });

  it('lets a shutdown wait for a job started in the background', async () => {
    let finishExtraction!: (value: PageText[]) => void;
    extractor.extractPages.mockReturnValue(
      new Promise<PageText[]>((resolve) => (finishExtraction = resolve)),
    );

    service.start('doc-1');
    const shutdown = service.beforeApplicationShutdown();
    await vi.waitFor(() => expect(extractor.extractPages).toHaveBeenCalled());
    expect(prisma.$transaction).not.toHaveBeenCalled();

    finishExtraction(pages(1));
    await shutdown;

    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
