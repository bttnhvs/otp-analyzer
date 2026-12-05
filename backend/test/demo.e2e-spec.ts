import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { AuthService } from './../src/auth/auth.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { makePdf } from './make-pdf.js';

// The shared demo account can read and chat, but not change shared data (ARCHITECTURE.md 4).
describe('Demo user (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token: string;
  let demoId: string;
  let documentId: string;
  let metricId: string;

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
    await prisma.user.deleteMany();
    // Created the way `npm run seed:demo` does it.
    demoId = (
      await app
        .get(AuthService)
        .ensureDemoUser('demo@example.com', 'demo-password')
    ).id;
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'demo@example.com', password: 'demo-password' })
      .expect(200);
    token = body.accessToken as string;

    const document = await prisma.document.create({
      data: {
        userId: demoId,
        title: 'Q1 2026 report',
        type: 'QUARTERLY_REPORT',
        periodYear: 2026,
        periodQuarter: 1,
        language: 'en',
        fileName: 'report.pdf',
        storagePath: 'not-used',
        status: 'READY',
        metricValues: { create: { key: 'ROE', value: 18, unit: '%' } },
      },
      select: { id: true, metricValues: { select: { id: true } } },
    });
    documentId = document.id;
    metricId = document.metricValues[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  function api(method: 'get' | 'post' | 'patch' | 'delete', path: string) {
    return request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  it('opens without a password, as the demo user only', async () => {
    await prisma.user.create({
      data: { email: 'anna@example.com', passwordHash: 'not-used' },
    });

    const { body } = await request(app.getHttpServer())
      .post('/api/auth/demo')
      .expect(200);

    expect(body.user).toEqual({
      id: demoId,
      email: 'demo@example.com',
      isDemo: true,
    });
    token = body.accessToken as string;
    await api('get', '/documents').expect(200);
  });

  it('answers 404 when there is no demo user', async () => {
    await prisma.user.deleteMany();
    await prisma.user.create({
      data: { email: 'anna@example.com', passwordHash: 'not-used' },
    });

    await request(app.getHttpServer()).post('/api/auth/demo').expect(404);
  });

  it('reports the demo flag to the frontend', async () => {
    const res = await api('get', '/auth/me').expect(200);

    expect(res.body).toMatchObject({ email: 'demo@example.com', isDemo: true });
  });

  it('cannot upload a document, and the file is not stored', async () => {
    const res = await api('post', '/documents')
      .attach('file', makePdf([['OTP Bank report']]), 'report.pdf')
      .field('title', 'Q2 2026 report')
      .field('type', 'QUARTERLY_REPORT')
      .field('periodYear', '2026')
      .field('periodQuarter', '2')
      .field('language', 'en')
      .expect(403);

    expect(res.body.message).toContain('demo account');
    expect(await prisma.document.count()).toBe(1);
    expect(await prisma.usageEvent.count()).toBe(0);
  });

  it('cannot delete a document', async () => {
    await api('delete', `/documents/${documentId}`).expect(403);

    expect(await prisma.document.count()).toBe(1);
  });

  it('cannot correct a metric', async () => {
    await api('patch', `/metrics/${metricId}`).send({ value: 99 }).expect(403);

    const stored = await prisma.metricValue.findUniqueOrThrow({
      where: { id: metricId },
    });
    expect(stored.value?.toNumber()).toBe(18);
    expect(stored.manuallyEdited).toBe(false);
  });

  it('can read documents and metrics', async () => {
    await api('get', '/documents').expect(200);
    await api('get', `/documents/${documentId}`).expect(200);
    await api('get', '/metrics').expect(200);
  });

  it('can chat within the stricter demo limit', async () => {
    // DEMO_DAILY_MESSAGE_LIMIT is 1 in the e2e config, DAILY_MESSAGE_LIMIT is 3.
    const { body } = await api('post', '/conversations').send({}).expect(201);
    const id = body.id as string;

    await api('post', `/conversations/${id}/messages`)
      .send({ content: 'What was the ROE?' })
      .expect(200);
    const res = await api('post', `/conversations/${id}/messages`)
      .send({ content: 'And the margin?' })
      .expect(429);

    expect(res.body.message).toContain('Daily limit reached (1 per 24 hours)');
  });
});
