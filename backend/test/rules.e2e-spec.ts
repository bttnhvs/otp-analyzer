import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { DEMO_RULES } from './../src/rules/demo-rules.js';
import {
  MAX_RULES_PER_USER,
  RulesService,
} from './../src/rules/rules.service.js';

describe('Rules (e2e)', () => {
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
    // Deleting the users also deletes their documents, metrics and rules (onDelete: Cascade).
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

  function api(
    token: string,
    method: 'get' | 'post' | 'delete',
    path = '/rules',
  ) {
    return request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  // The 2026 Q1 report with a CET1 ratio and the share data for P/B.
  async function addReport(userId: string): Promise<string> {
    const document = await prisma.document.create({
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
        metricValues: {
          create: [
            { key: 'CET1', value: 17.6, unit: '%', sourcePage: 3 },
            { key: 'CLOSING_PRICE', value: 35420, unit: 'HUF', sourcePage: 2 },
            {
              key: 'BOOK_VALUE_PER_SHARE',
              value: 22930,
              unit: 'HUF',
              sourcePage: 2,
            },
          ],
        },
      },
    });
    return document.id;
  }

  const P_B_BELOW = {
    subject: 'PRICE_TO_BOOK',
    condition: 'BELOW',
    threshold: 1.6,
  };

  it('stores rules and checks them against the newest report', async () => {
    const anna = await register('anna@example.com');
    const documentId = await addReport(anna.userId);
    const created = await api(anna.token, 'post').send(P_B_BELOW).expect(201);
    await api(anna.token, 'post')
      .send({ subject: 'CET1', condition: 'BELOW', threshold: 16 })
      .expect(201);

    const res = await api(anna.token, 'get').expect(200);

    expect(created.body).toEqual({
      id: expect.any(String) as unknown,
      ...P_B_BELOW,
    });
    expect(res.body).toEqual([
      {
        ...created.body,
        names: expect.any(Object) as unknown,
        unit: null,
        met: true,
        current: {
          value: 1.54,
          periodYear: 2026,
          periodQuarter: 1,
          price: 35420,
          documentId,
          sourcePage: 2,
        },
      },
      expect.objectContaining({
        subject: 'CET1',
        unit: '%',
        met: false,
        current: expect.objectContaining({
          value: 17.6,
          sourcePage: 3,
        }) as unknown,
      }) as unknown,
    ]);
  });

  it("checks the ratios at the user's price", async () => {
    const anna = await register('anna@example.com');
    await addReport(anna.userId);
    await api(anna.token, 'post').send(P_B_BELOW).expect(201);

    const res = await api(anna.token, 'get', '/rules?price=45860').expect(200);

    expect(res.body[0]).toMatchObject({
      met: false,
      current: { value: 2, price: 45860 },
    });
  });

  it('returns no result when there is no figure yet', async () => {
    const anna = await register('anna@example.com');
    await api(anna.token, 'post').send(P_B_BELOW).expect(201);

    const res = await api(anna.token, 'get').expect(200);

    expect(res.body[0]).toMatchObject({ met: null, current: null });
  });

  it("never shows, uses or deletes another user's data", async () => {
    const anna = await register('anna@example.com');
    const bela = await register('bela@example.com');
    await addReport(anna.userId);
    const { body: annasRule } = await api(anna.token, 'post').send(P_B_BELOW);

    expect((await api(bela.token, 'get').expect(200)).body).toEqual([]);
    await api(bela.token, 'delete', `/rules/${annasRule.id}`).expect(404);
    expect((await api(anna.token, 'get')).body).toHaveLength(1);

    // Béla's rule is not checked against Anna's report.
    await api(bela.token, 'post').send(P_B_BELOW).expect(201);
    expect((await api(bela.token, 'get')).body[0].current).toBeNull();
  });

  it('deletes a rule', async () => {
    const anna = await register('anna@example.com');
    const { body: rule } = await api(anna.token, 'post').send(P_B_BELOW);

    await api(anna.token, 'delete', `/rules/${rule.id}`).expect(204);

    expect((await api(anna.token, 'get')).body).toEqual([]);
    await api(anna.token, 'delete', `/rules/${rule.id}`).expect(404);
  });

  it('rejects invalid input', async () => {
    const anna = await register('anna@example.com');

    for (const change of [
      { subject: 'GOLD' },
      { condition: 'EQUAL' },
      { threshold: '1.5' },
      { threshold: 1.125 },
      { threshold: 1e9 },
    ]) {
      await api(anna.token, 'post')
        .send({ ...P_B_BELOW, ...change })
        .expect(400);
    }
    await api(anna.token, 'get', '/rules?price=0').expect(400);
    await api(anna.token, 'get', '/rules?price=abc').expect(400);
    await api(anna.token, 'delete', '/rules/not-a-uuid').expect(400);
  });

  it('limits the number of rules per user', async () => {
    const anna = await register('anna@example.com');
    await prisma.rule.createMany({
      data: Array.from({ length: MAX_RULES_PER_USER }, () => ({
        userId: anna.userId,
        subject: 'CET1',
        condition: 'BELOW' as const,
        threshold: 16,
      })),
    });

    await api(anna.token, 'post').send(P_B_BELOW).expect(409);
  });

  it('lets the demo user read the rules but not change them', async () => {
    const demo = await register('demo@example.com');
    const { body: rule } = await api(demo.token, 'post').send(P_B_BELOW);
    await prisma.user.update({
      where: { id: demo.userId },
      data: { isDemo: true },
    });

    await api(demo.token, 'post').send(P_B_BELOW).expect(403);
    await api(demo.token, 'delete', `/rules/${rule.id}`).expect(403);
    expect((await api(demo.token, 'get').expect(200)).body).toHaveLength(1);
  });

  it('adds the example rules once, in their order', async () => {
    const demo = await register('demo@example.com');
    const rules = app.get(RulesService);

    expect(await rules.createIfNone(demo.userId, DEMO_RULES)).toBe(3);
    expect(await rules.createIfNone(demo.userId, DEMO_RULES)).toBe(0);

    const { body } = await api(demo.token, 'get').expect(200);
    expect(body).toMatchObject(DEMO_RULES);
  });

  it('requires a login', async () => {
    await request(app.getHttpServer()).get('/api/rules').expect(401);
  });
});
