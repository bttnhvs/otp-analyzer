import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from './../src/app.module.js';
import { RetrievalService } from './../src/chat/retrieval.service.js';
import { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addDocument as addDocumentFixture } from './fixtures.js';

// Runs the real vector search on the test database. The tests use the fake embedding provider:
// the same text always gets the same vector, so a question equal to a chunk's text finds that chunk first.
describe('RetrievalService (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let embeddings: EmbeddingProvider;
  let retrieval: RetrievalService;
  let annaId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    embeddings = app.get(EmbeddingProvider);
    retrieval = app.get(RetrievalService);
  });

  beforeEach(async () => {
    // Deleting the users also deletes their documents and chunks (onDelete: Cascade).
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

  function addDocument(
    userId: string,
    texts: string[],
    data?: Parameters<typeof addDocumentFixture>[4],
  ): Promise<string> {
    return addDocumentFixture(prisma, embeddings, userId, texts, data);
  }

  it('returns the most similar chunk first, with its document and page', async () => {
    const documentId = await addDocument(annaId, [
      'Net interest margin was 4.1 percent in the first quarter',
      'Consolidated profit after tax grew by 12 percent',
      'The bank opened new branches in Serbia',
    ]);

    const chunks = await retrieval.search(
      annaId,
      'Consolidated profit after tax grew by 12 percent',
    );

    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toEqual({
      id: expect.any(String),
      content: 'Consolidated profit after tax grew by 12 percent',
      pageNumber: 2,
      documentId,
      title: 'Q1 2026 report',
      periodYear: 2026,
      periodQuarter: 1,
    });
  });

  it('returns at most topK chunks', async () => {
    await addDocument(annaId, ['first chunk', 'second chunk', 'third chunk']);

    const chunks = await retrieval.search(annaId, 'chunk', {}, 2);

    expect(chunks).toHaveLength(2);
  });

  it("never returns another user's chunks", async () => {
    const bobId = await createUser('bob@example.com');
    await addDocument(bobId, ['Net interest margin was 4.1 percent']);
    const annasDocument = await addDocument(annaId, [
      'Dividend per share was 371 forints',
    ]);

    const chunks = await retrieval.search(
      annaId,
      'Net interest margin was 4.1 percent',
    );

    expect(chunks.map((chunk) => chunk.documentId)).toEqual([annasDocument]);
  });

  it('only searches READY documents', async () => {
    await addDocument(annaId, ['Net interest margin was 4.1 percent'], {
      status: 'PROCESSING',
    });
    await addDocument(annaId, ['Net interest margin was 3.9 percent'], {
      status: 'FAILED',
    });

    const chunks = await retrieval.search(annaId, 'Net interest margin');

    expect(chunks).toEqual([]);
  });

  it('applies the type and year filters', async () => {
    const q1Report = await addDocument(annaId, [
      'Net interest margin in 2026 Q1',
    ]);
    await addDocument(annaId, ['Net interest margin in 2025'], {
      type: 'ANNUAL_REPORT',
      periodYear: 2025,
      periodQuarter: null,
    });
    const report2024 = await addDocument(
      annaId,
      ['Net interest margin in 2024 Q4'],
      {
        periodYear: 2024,
        periodQuarter: 4,
      },
    );

    const byType = await retrieval.search(annaId, 'Net interest margin', {
      type: 'QUARTERLY_REPORT',
    });
    expect(byType.map((chunk) => chunk.documentId).sort()).toEqual(
      [q1Report, report2024].sort(),
    );

    const byYears = await retrieval.search(annaId, 'Net interest margin', {
      fromYear: 2025,
      toYear: 2026,
    });
    expect(
      byYears.map((chunk) => chunk.periodYear).sort((a, b) => a - b),
    ).toEqual([2025, 2026]);

    const both = await retrieval.search(annaId, 'Net interest margin', {
      type: 'QUARTERLY_REPORT',
      toYear: 2025,
    });
    expect(both.map((chunk) => chunk.documentId)).toEqual([report2024]);
  });

  // With the fake embeddings a question that is no chunk's exact text has a random order by meaning,
  // so these chunks can only come first because of their words.
  it('finds a chunk by a rare word of the question', async () => {
    await addDocument(annaId, [
      'The ratio of the group improved',
      'The MREL ratio of the group was 26.1 percent',
      'The cost ratio of the group was 40.6 percent',
      'The group opened new branches',
    ]);

    const [first] = await retrieval.search(annaId, 'MREL ratio of the group');

    expect(first.content).toContain('MREL');
  });

  it('finds an English chunk from a Hungarian question', async () => {
    await addDocument(annaId, [
      'The bank opened new branches',
      'The dividend was 300 billion',
      'Loans grew by 2 percent',
    ]);

    const [first] = await retrieval.search(annaId, 'Mennyi volt az osztalék?');

    expect(first.content).toContain('dividend');
  });

  it('prefers the report of the quarter named in the question, and keeps the others', async () => {
    const texts = ['Operating expenses grew because of wages'];
    await addDocument(annaId, texts, { periodYear: 2025, periodQuarter: 1 });
    await addDocument(annaId, texts, { periodYear: 2026, periodQuarter: 3 });
    await addDocument(annaId, texts, { periodYear: 2025, periodQuarter: 4 });

    const chunks = await retrieval.search(
      annaId,
      'Why did operating expenses grow in 3Q 2026?',
    );

    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toMatchObject({ periodYear: 2026, periodQuarter: 3 });
  });
});
