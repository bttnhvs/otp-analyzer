import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const credentials = { email: 'anna@example.com', password: 'secret-password' };

describe('Auth (e2e)', () => {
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

  // Every test starts from an empty user table (this is the test database, see vitest.config.e2e.ts).
  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  const register = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/register').send(body);
  const login = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/login').send(body);

  describe('POST /api/auth/register', () => {
    it('creates the user and returns a token', async () => {
      const res = await register(credentials).expect(201);

      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user).toEqual({
        id: expect.any(String),
        email: 'anna@example.com',
        isDemo: false,
      });
    });

    it('rejects an email that is already registered', async () => {
      await register(credentials).expect(201);

      await register({ ...credentials, email: 'ANNA@example.com' }).expect(409);
    });

    it('rejects an invalid body', async () => {
      await register({ email: 'not-an-email', password: 'short' }).expect(400);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await register(credentials).expect(201);
    });

    it('returns a token for the correct password', async () => {
      const res = await login(credentials).expect(200);

      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user.email).toBe('anna@example.com');
    });

    it('rejects a wrong password', async () => {
      await login({ ...credentials, password: 'wrong-password' }).expect(401);
    });

    it('rejects an unknown email', async () => {
      await login({ ...credentials, email: 'nobody@example.com' }).expect(401);
    });
  });

  describe('GET /api/auth/me', () => {
    it('rejects a request without a token', async () => {
      await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    });

    it('returns the logged-in user', async () => {
      const { body } = await register(credentials).expect(201);

      const res = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${body.accessToken}`)
        .expect(200);

      expect(res.body).toEqual(body.user);
    });
  });
});
