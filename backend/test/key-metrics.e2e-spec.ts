import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from './../src/app.module.js';
import { KeyMetricsService } from './../src/chat/key-metrics.service.js';
import type { Prisma } from './../src/generated/prisma/client.js';
import { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addDocument } from './fixtures.js';

describe('KeyMetricsService (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let keyMetrics: KeyMetricsService;
  let annaId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    keyMetrics = app.get(KeyMetricsService);
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    annaId = await createUser('anna@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  async function createUser(email: string): Promise<string> {
    const user = await prisma.user.create({
      data: { email, passwordHash: 'not-used' },
    });
    return user.id;
  }

  // [key, value, page] per metric; all in %.
  async function addReport(
    userId: string,
    metrics: [string, number | null, number | null][],
    data?: Partial<Prisma.DocumentUncheckedCreateInput>,
    texts: string[] = [], // one page each
  ): Promise<string> {
    const embeddings = app.get(EmbeddingProvider);
    const id = await addDocument(prisma, embeddings, userId, texts, data);
    await prisma.metricValue.createMany({
      data: metrics.map(([key, value, sourcePage]) => ({
        documentId: id,
        key,
        value,
        unit: '%',
        sourcePage,
      })),
    });
    return id;
  }

  it('returns one source per page, with the names and values of its metrics', async () => {
    const documentId = await addReport(annaId, [
      ['NIM', 4.1, 2],
      ['ROE', 21.5, 2],
      ['STAGE3_RATIO', 3.4, 13],
    ]);

    const sources = await keyMetrics.findSources(annaId);

    expect(sources).toHaveLength(2);
    expect(sources[0]).toMatchObject({
      documentId,
      title: 'Q1 2026 report',
      periodYear: 2026,
      periodQuarter: 1,
      pageNumber: 2,
      content:
        'Key metrics of the whole group:\n' +
        'Net interest margin / Nettó kamatmarzs: 4.1 %\n' +
        'Return on equity (ROE) / Sajáttőke-arányos megtérülés (ROE): 21.5 %',
    });
    expect(sources[1].pageNumber).toBe(13);
  });

  it('leaves out missing values and values without a page to cite', async () => {
    await addReport(annaId, [
      ['NIM', null, null],
      ['ROE', 21.5, null],
    ]);

    expect(await keyMetrics.findSources(annaId)).toEqual([]);
  });

  it("never returns another user's metrics", async () => {
    await addReport(await createUser('bob@example.com'), [['NIM', 4.1, 2]]);

    expect(await keyMetrics.findSources(annaId)).toEqual([]);
  });

  it('applies the type and year filters, newest report first', async () => {
    for (const periodYear of [2023, 2024, 2025]) {
      await addReport(annaId, [['NIM', 4.1, 2]], { periodYear });
    }

    const sources = await keyMetrics.findSources(annaId, { fromYear: 2024 });
    expect(sources.map((source) => source.periodYear)).toEqual([2025, 2024]);
    expect(
      await keyMetrics.findSources(annaId, { type: 'ANNUAL_REPORT' }),
    ).toEqual([]);
  });

  describe('findMainPages', () => {
    const PAGES = ['Cover', 'Total income 768 billion', 'Loan quality'];

    async function addQuarter(periodYear: number, periodQuarter: number) {
      await addReport(
        annaId,
        [
          ['STAGE3_RATIO', 3.4, 3],
          ['NIM', 4.1, 2],
          ['ROE', 21.5, 2],
        ],
        { periodYear, periodQuarter },
        PAGES,
      );
    }

    it('returns the page most metrics are on, from the quarter named in the question', async () => {
      await addQuarter(2026, 1);
      await addQuarter(2026, 2);

      const pages = await keyMetrics.findMainPages(
        annaId,
        'What was the total income in 1Q 2026?',
      );

      expect(pages).toHaveLength(1);
      expect(pages[0]).toMatchObject({
        content: 'Total income 768 billion',
        pageNumber: 2,
        periodYear: 2026,
        periodQuarter: 1,
      });
    });

    it('takes the newest report when no quarter is named', async () => {
      await addQuarter(2026, 2);
      await addQuarter(2025, 4);

      const pages = await keyMetrics.findMainPages(annaId, 'Total income?');

      expect(pages.map((page) => page.periodYear)).toEqual([2026]);
    });

    it("never returns another user's page", async () => {
      await addQuarter(2026, 2);
      const bobId = await createUser('bob@example.com');

      expect(await keyMetrics.findMainPages(bobId, 'In 2Q 2026?')).toEqual([]);
    });
  });
});
