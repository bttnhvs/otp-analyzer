import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import { CountryProfitService } from './../src/metrics/country-profit.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TABLE_2024_Q4, TABLE_2026_Q3 } from './country-tables.js';
import { addDocument } from './fixtures.js';

describe('Profit by country (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let service: CountryProfitService;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    service = app.get(CountryProfitService);
  });

  beforeEach(async () => {
    // An unreadable table is logged on purpose; keep the test output clean.
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await prisma.user.deleteMany();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  async function register(email: string) {
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'secret-password' })
      .expect(201);
    return {
      token: body.accessToken as string,
      userId: body.user.id as string,
    };
  }

  function addReport(
    userId: string,
    periodYear: number,
    periodQuarter: number,
    table: string,
  ) {
    return addDocument(
      prisma,
      app.get(EmbeddingProvider),
      userId,
      ['Cover page', table],
      { periodYear, periodQuarter },
    );
  }

  async function getCountries(token: string) {
    const { body } = await request(app.getHttpServer())
      .get('/api/metrics/countries')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return body as Awaited<ReturnType<CountryProfitService['list']>>;
  }

  it('returns the quarters with their source, oldest first, and an unreadable one as empty', async () => {
    const anna = await register('anna@example.com');
    const id = await addReport(anna.userId, 2026, 3, TABLE_2026_Q3);
    await addReport(anna.userId, 2024, 4, TABLE_2024_Q4);
    await addReport(anna.userId, 2026, 4, 'No such table');
    await service.extractForUser(anna.userId);
    await service.extractForUser(anna.userId); // running it again replaces the rows

    const quarters = await getCountries(anna.token);

    expect(
      quarters.map((q) => [q.periodYear, q.periodQuarter, q.countries.length]),
    ).toEqual([
      [2024, 4, 12],
      [2026, 3, 12],
      [2026, 4, 0],
    ]);
    expect(quarters[1]).toMatchObject({
      documentId: id,
      sourcePage: 2,
      total: 354.976,
    });
    expect(quarters[1].countries[1]).toEqual({
      key: 'BULGARIA',
      name: 'Bulgaria',
      value: 59.927,
      sourceSnippet: expect.stringContaining('DSK Group') as unknown,
    });
  });

  it('prefers a readable report when a quarter has two', async () => {
    const anna = await register('anna@example.com');
    await addReport(anna.userId, 2026, 3, TABLE_2026_Q3);
    await addReport(anna.userId, 2026, 3, 'A Hungarian report');
    await service.extractForUser(anna.userId);

    const quarters = await getCountries(anna.token);

    expect(quarters).toHaveLength(1);
    expect(quarters[0].total).toBe(354.976);
  });

  it("never returns another user's figures, and needs a login", async () => {
    const anna = await register('anna@example.com');
    const bela = await register('bela@example.com');
    await addReport(anna.userId, 2026, 3, TABLE_2026_Q3);
    await service.extractForUser(anna.userId);

    expect(await getCountries(bela.token)).toEqual([]);
    await request(app.getHttpServer())
      .get('/api/metrics/countries')
      .expect(401);
  });
});
