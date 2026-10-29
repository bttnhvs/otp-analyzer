import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { mkdir, readdir, rm } from 'node:fs/promises';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TEST_UPLOAD_DIR } from './test-database.js';

const pdf = Buffer.from('%PDF-1.7\n% minimal test file\n');
const fields = {
  title: 'Q1 2026 report',
  type: 'QUARTERLY_REPORT',
  periodYear: '2026',
  periodQuarter: '1',
  language: 'en',
};

describe('Documents (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token: string;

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
    // Deleting the users also deletes their documents (onDelete: Cascade).
    await prisma.user.deleteMany();
    // Empty the upload folder; the storage service only creates it once, at startup.
    await rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
    await mkdir(TEST_UPLOAD_DIR, { recursive: true });

    const { body } = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'anna@example.com', password: 'secret-password' })
      .expect(201);
    token = body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  function upload(file: Buffer, values: Record<string, string> = fields) {
    const req = request(app.getHttpServer())
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file, 'report.pdf');
    for (const [key, value] of Object.entries(values)) {
      void req.field(key, value);
    }
    return req;
  }

  it('stores the PDF and returns the new document', async () => {
    const res = await upload(pdf).expect(201);

    expect(res.body).toMatchObject({
      title: 'Q1 2026 report',
      type: 'QUARTERLY_REPORT',
      periodYear: 2026,
      periodQuarter: 1,
      language: 'en',
      fileName: 'report.pdf',
      status: 'UPLOADED',
    });
    expect(res.body).not.toHaveProperty('storagePath');
    expect(await readdir(TEST_UPLOAD_DIR)).toHaveLength(1);
  });

  it('rejects a file that is not a PDF', async () => {
    const res = await upload(Buffer.from('plain text')).expect(400);

    expect(res.body.message).toBe('Only PDF files are accepted');
  });

  it('rejects a file over the size limit', async () => {
    const tooLarge = Buffer.concat([pdf, Buffer.alloc(1024 * 1024)]);

    await upload(tooLarge).expect(413);
  });

  it('requires the quarter for a quarterly report', async () => {
    const { periodQuarter: _periodQuarter, ...withoutQuarter } = fields;

    await upload(pdf, withoutQuarter).expect(400);
  });

  it('accepts an annual report without a quarter', async () => {
    const { periodQuarter: _periodQuarter, ...withoutQuarter } = fields;

    const res = await upload(pdf, {
      ...withoutQuarter,
      type: 'ANNUAL_REPORT',
    }).expect(201);
    expect(res.body.periodQuarter).toBeNull();
  });

  it('rejects uploads over the daily limit (2 in the e2e config)', async () => {
    await upload(pdf).expect(201);
    await upload(pdf).expect(201);

    const res = await upload(pdf).expect(429);
    expect(res.body.message).toContain('Daily limit reached');
  });

  it('requires a token', async () => {
    await request(app.getHttpServer())
      .post('/api/documents')
      .attach('file', pdf, 'report.pdf')
      .expect(401);
  });
});
