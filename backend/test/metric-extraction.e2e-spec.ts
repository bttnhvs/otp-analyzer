import { Test } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import { AppModule } from './../src/app.module.js';
import { type ChatMessage, ChatProvider } from './../src/llm/chat-provider.js';
import { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import { MetricExtractionService } from './../src/metrics/metric-extraction.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addDocument } from './fixtures.js';

// Replaces the chat model: answers by the metric named in the prompt, from a script set by each test.
class ScriptedChatProvider extends ChatProvider {
  // English metric name → the JSON answer, or an Error to throw. Unlisted metrics get null.
  script: Record<string, unknown> = {};
  prompts: string[] = [];

  // eslint-disable-next-line require-yield
  async *stream(): AsyncIterable<string> {
    throw new Error('Not used in these tests');
  }

  completeJson(messages: ChatMessage[]): Promise<unknown> {
    const prompt = messages.at(-1)!.content;
    this.prompts.push(prompt);
    const name = Object.keys(this.script).find((n) =>
      prompt.startsWith(`Metric: ${n} (`),
    );
    const answer = name === undefined ? null : this.script[name];
    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(answer);
  }
}

describe('Metric extraction (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let embeddings: EmbeddingProvider;
  let extraction: MetricExtractionService;
  const chat = new ScriptedChatProvider();
  let userId: string;

  const pages = [
    'Key figures 2026 Q1\nNet interest margin 4.1% 3.9%\nROE (adjusted) 21.5%',
    'Cost/income ratio 41.2%',
  ];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ChatProvider)
      .useValue(chat)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    embeddings = app.get(EmbeddingProvider);
    extraction = app.get(MetricExtractionService);
  });

  beforeEach(async () => {
    // Rejected answers and failed calls are logged on purpose; keep the test output clean.
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await prisma.user.deleteMany();
    chat.script = {};
    chat.prompts = [];
    const user = await prisma.user.create({
      data: { email: 'anna@example.com', passwordHash: 'not-used' },
    });
    userId = user.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  async function extractFrom(
    type: 'QUARTERLY_REPORT' | 'INVESTOR_PRESENTATION',
  ) {
    const id = await addDocument(prisma, embeddings, userId, pages, { type });
    const document = await prisma.document.findUniqueOrThrow({ where: { id } });
    await extraction.extract(document);
    const rows = await prisma.metricValue.findMany({
      where: { documentId: id },
    });
    // Keyed by metric, with value as a number (Prisma returns Decimal).
    return Object.fromEntries(
      rows.map((row) => [
        row.key,
        {
          value: row.value === null ? null : Number(row.value),
          unit: row.unit,
          sourcePage: row.sourcePage,
          sourceSnippet: row.sourceSnippet,
        },
      ]),
    );
  }

  it('stores a validated value with its page and snippet, and every other metric as missing', async () => {
    chat.script = {
      'Net interest margin': {
        value: 4.1,
        reportedUnit: '%',
        pageNumber: 1,
        snippet: 'Net interest margin 4.1%',
      },
    };

    const metrics = await extractFrom('QUARTERLY_REPORT');

    expect(Object.keys(metrics)).toHaveLength(10);
    expect(metrics.NIM).toEqual({
      value: 4.1,
      unit: '%',
      sourcePage: 1,
      sourceSnippet: 'Net interest margin 4.1%',
    });
    // Not found is stored as missing, not as zero (SPEC.md 5.4).
    expect(metrics.CET1).toEqual({
      value: null,
      unit: '%',
      sourcePage: null,
      sourceSnippet: null,
    });
  });

  it('sends the period and the first table with the row of the metric', async () => {
    // Page 3 repeats the row for a subsidiary; the group's table comes first.
    const id = await addDocument(prisma, embeddings, userId, [
      ...pages,
      'Subsidiary\nNet interest margin 7.7%',
    ]);
    await extraction.extract(
      await prisma.document.findUniqueOrThrow({ where: { id } }),
    );

    const nimPrompt = chat.prompts.find((p) =>
      p.startsWith('Metric: Net interest margin ('),
    )!;
    expect(nimPrompt).toContain(
      'Period: the quarter 2026 Q1 alone (not year-to-date)',
    );
    expect(nimPrompt).toContain('[page 1]\nKey figures 2026 Q1');
    expect(nimPrompt).not.toContain('7.7%');
  });

  it('falls back to the most similar excerpts when no table has the row label', async () => {
    await extractFrom('QUARTERLY_REPORT');

    const cet1Prompt = chat.prompts.find((p) =>
      p.startsWith('Metric: CET1 ratio ('),
    )!;
    expect(cet1Prompt).toContain('[page 1]\nKey figures 2026 Q1');
    expect(cet1Prompt).toContain('[page 2]\nCost/income ratio 41.2%');
  });

  it('stores a made-up value as missing: its snippet is not on the page', async () => {
    chat.script = {
      'Return on equity (ROE)': {
        value: 18,
        reportedUnit: '%',
        pageNumber: 1,
        snippet: 'ROE (adjusted) 18%',
      },
    };

    const metrics = await extractFrom('QUARTERLY_REPORT');

    expect(metrics.ROE.value).toBeNull();
  });

  it('keeps going when one model call fails', async () => {
    chat.script = {
      'Net interest margin': new Error('503 high demand'),
      'Cost/income ratio': {
        value: 41.2,
        reportedUnit: '%',
        pageNumber: 2,
        snippet: 'Cost/income ratio 41.2%',
      },
    };

    const metrics = await extractFrom('QUARTERLY_REPORT');

    expect(metrics.NIM.value).toBeNull();
    expect(metrics.COST_INCOME.value).toBe(41.2);
  });

  it('does not extract from an investor presentation', async () => {
    const metrics = await extractFrom('INVESTOR_PRESENTATION');

    expect(metrics).toEqual({});
    expect(chat.prompts).toEqual([]);
  });

  describe('extracting again', () => {
    const nimAnswer = {
      value: 4.1,
      reportedUnit: '%',
      pageNumber: 1,
      snippet: 'Net interest margin 4.1%',
    };

    it('keeps a value corrected by hand and does not ask the model about it', async () => {
      const id = await addDocument(prisma, embeddings, userId, pages);
      await prisma.metricValue.create({
        data: {
          documentId: id,
          key: 'NIM',
          value: 4.2,
          unit: '%',
          manuallyEdited: true,
        },
      });
      chat.script = { 'Net interest margin': nimAnswer };

      await extraction.extract(
        await prisma.document.findUniqueOrThrow({ where: { id } }),
      );

      const nim = await prisma.metricValue.findUniqueOrThrow({
        where: { documentId_key: { documentId: id, key: 'NIM' } },
      });
      expect(Number(nim.value)).toBe(4.2);
      expect(
        chat.prompts.some((p) => p.includes('Net interest margin (')),
      ).toBe(false);
    });

    it('extracts only the requested metrics and leaves the others alone', async () => {
      const id = await addDocument(prisma, embeddings, userId, pages);
      await prisma.metricValue.create({
        data: { documentId: id, key: 'ROE', value: 18.3, unit: '%' },
      });
      chat.script = { 'Net interest margin': nimAnswer };

      await extraction.extractForUser(userId, ['NIM']);

      const rows = await prisma.metricValue.findMany({
        where: { documentId: id },
        orderBy: { key: 'asc' },
      });
      expect(rows.map((row) => [row.key, Number(row.value)])).toEqual([
        ['NIM', 4.1],
        ['ROE', 18.3],
      ]);
      expect(chat.prompts).toHaveLength(1);
    });

    it("re-extracts the user's ready reports only, and counts what was found", async () => {
      const ready = await addDocument(prisma, embeddings, userId, pages);
      await addDocument(prisma, embeddings, userId, pages, {
        status: 'FAILED',
      });
      const bob = await prisma.user.create({
        data: { email: 'bob@example.com', passwordHash: 'not-used' },
      });
      await addDocument(prisma, embeddings, bob.id, pages);
      chat.script = { 'Net interest margin': nimAnswer };

      const results = await extraction.extractForUser(userId);

      expect(results).toEqual([{ title: 'Q1 2026 report', found: 1 }]);
      const documentIds = await prisma.metricValue.findMany({
        select: { documentId: true },
        distinct: ['documentId'],
      });
      expect(documentIds).toEqual([{ documentId: ready }]);
    });
  });
});
