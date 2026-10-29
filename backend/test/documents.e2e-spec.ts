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

  describe('reading and deleting', () => {
    let otherToken: string;

    beforeEach(async () => {
      const { body } = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ email: 'bela@example.com', password: 'secret-password' })
        .expect(201);
      otherToken = body.accessToken;
    });

    const get = (path: string, as: string) =>
      request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${as}`);
    const del = (path: string, as: string) =>
      request(app.getHttpServer())
        .delete(path)
        .set('Authorization', `Bearer ${as}`);

    it('lists only the user’s own documents, with filters', async () => {
      await upload(pdf).expect(201);
      await upload(pdf, {
        ...fields,
        periodYear: '2025',
        periodQuarter: '4',
      }).expect(201);

      const all = await get('/api/documents', token).expect(200);
      expect(all.body.map((d: { periodYear: number }) => d.periodYear)).toEqual(
        [2026, 2025],
      );

      const filtered = await get(
        '/api/documents?year=2025&quarter=4',
        token,
      ).expect(200);
      expect(filtered.body).toHaveLength(1);

      const others = await get('/api/documents', otherToken).expect(200);
      expect(others.body).toEqual([]);
    });

    it('returns one document and streams its PDF', async () => {
      const { body: created } = await upload(pdf).expect(201);

      const one = await get(`/api/documents/${created.id}`, token).expect(200);
      expect(one.body.id).toBe(created.id);

      const file = await get(`/api/documents/${created.id}/file`, token)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
      expect(file.body).toEqual(pdf);
    });

    it('hides another user’s document behind 404', async () => {
      const { body: created } = await upload(pdf).expect(201);

      await get(`/api/documents/${created.id}`, otherToken).expect(404);
      await get(`/api/documents/${created.id}/file`, otherToken).expect(404);
      await del(`/api/documents/${created.id}`, otherToken).expect(404);

      // Still there for its owner.
      await get(`/api/documents/${created.id}`, token).expect(200);
    });

    it('deletes the document and its file', async () => {
      const { body: created } = await upload(pdf).expect(201);

      await del(`/api/documents/${created.id}`, token).expect(204);

      await get(`/api/documents/${created.id}`, token).expect(404);
      expect(await readdir(TEST_UPLOAD_DIR)).toEqual([]);
    });

    it('rejects a malformed id with 400', async () => {
      await get('/api/documents/not-a-uuid', token).expect(400);
    });
  });
});
