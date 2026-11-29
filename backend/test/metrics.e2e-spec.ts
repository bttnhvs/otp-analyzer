import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import type { Prisma } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Metrics (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    // Deleting the users also deletes their documents and metrics (onDelete: Cascade).
    await prisma.user.deleteMany();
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

  // A READY document of the user with the given ROE value (no PDF or chunks needed here).
  async function addRoe(
    userId: string,
    value: number | null,
    data: Partial<Prisma.DocumentUncheckedCreateInput> = {},
  ) {
    await prisma.document.create({
      data: {
        userId,
        title: 'Q1 2026 report',
        type: 'QUARTERLY_REPORT',
        periodYear: 2026,
        periodQuarter: 1,
        language: 'en',
        fileName: 'report.pdf',
        storagePath: 'not-used',
        status: 'READY',
        ...data,
        metricValues: {
          create: {
            key: 'ROE',
            value,
            unit: '%',
            sourcePage: value === null ? null : 3,
            sourceSnippet: value === null ? null : `ROE (adjusted) ${value}%`,
          },
        },
      },
    });
  }

  function getMetrics(token: string, query = '') {
    return request(app.getHttpServer())
      .get(`/api/metrics${query}`)
      .set('Authorization', `Bearer ${token}`);
  }

  it('returns quarterly series with the value as a number and its evidence', async () => {
    const anna = await register('anna@example.com');
    await addRoe(anna.userId, 18.25);
    await addRoe(anna.userId, null, {
      periodQuarter: 2,
      title: 'Q2 2026 report',
    });

    const res = await getMetrics(anna.token, '?keys=ROE,NIM').expect(200);

    expect(res.body).toEqual([
      {
        key: 'ROE',
        names: expect.any(Object) as unknown,
        unit: '%',
        points: [
          expect.objectContaining({
            periodYear: 2026,
            periodQuarter: 1,
            value: 18.25,
            documentTitle: 'Q1 2026 report',
            sourcePage: 3,
            sourceSnippet: 'ROE (adjusted) 18.25%',
            manuallyEdited: false,
          }) as unknown,
          expect.objectContaining({ periodQuarter: 2, value: null }) as unknown,
        ],
      },
      expect.objectContaining({ key: 'NIM', points: [] }) as unknown,
    ]);
  });

  it('returns all metrics when no keys are given', async () => {
    const anna = await register('anna@example.com');

    const res = await getMetrics(anna.token).expect(200);

    expect(res.body).toHaveLength(7);
  });

  it('keeps quarterly and full-year values apart', async () => {
    const anna = await register('anna@example.com');
    await addRoe(anna.userId, 18);
    await addRoe(anna.userId, 21, {
      type: 'ANNUAL_REPORT',
      periodYear: 2025,
      periodQuarter: null,
    });

    const quarter = await getMetrics(anna.token, '?keys=ROE').expect(200);
    const year = await getMetrics(anna.token, '?keys=ROE&granularity=year');

    expect(
      quarter.body[0].points.map((p: { value: number }) => p.value),
    ).toEqual([18]);
    expect(year.body[0].points.map((p: { value: number }) => p.value)).toEqual([
      21,
    ]);
  });

  it('filters by year range', async () => {
    const anna = await register('anna@example.com');
    await addRoe(anna.userId, 15, { periodYear: 2024 });
    await addRoe(anna.userId, 18, { periodYear: 2026 });

    const res = await getMetrics(anna.token, '?keys=ROE&fromYear=2025').expect(
      200,
    );

    expect(res.body[0].points.map((p: { value: number }) => p.value)).toEqual([
      18,
    ]);
  });

  it("never returns another user's metrics", async () => {
    const anna = await register('anna@example.com');
    const bela = await register('bela@example.com');
    await addRoe(anna.userId, 18);

    const res = await getMetrics(bela.token, '?keys=ROE').expect(200);

    expect(res.body[0].points).toEqual([]);
  });

  it('rejects unknown keys and granularities', async () => {
    const anna = await register('anna@example.com');

    await getMetrics(anna.token, '?keys=ROE,PRICE').expect(400);
    await getMetrics(anna.token, '?granularity=month').expect(400);
  });

  it('requires a login', async () => {
    await request(app.getHttpServer()).get('/api/metrics').expect(401);
  });
});
