import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import { FAKE_ANSWER } from './../src/llm/fake-chat-provider.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addDocument } from './fixtures.js';

interface SseEvent {
  event: string;
  data: unknown;
}

// Splits a Server-Sent Events body into its "event: …\ndata: …" blocks.
function parseSse(body: string): SseEvent[] {
  return body
    .split('\n\n')
    .filter((block) => block.trim() !== '')
    .map((block) => {
      const lines = block.split('\n');
      const event = lines.find((line) => line.startsWith('event: '))!.slice(7);
      const data = lines.find((line) => line.startsWith('data: '))!.slice(6);
      return { event, data: JSON.parse(data) as unknown };
    });
}

// The tests run with the fake chat provider, which always streams FAKE_ANSWER ("… the first source [1].").
describe('Chat (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let embeddings: EmbeddingProvider;
  let token: string;
  let userId: string;
  let conversationId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    embeddings = app.get(EmbeddingProvider);
  });

  beforeEach(async () => {
    // Deleting the users also deletes their documents, chunks and conversations (onDelete: Cascade).
    await prisma.user.deleteMany();
    ({ token, userId } = await register('anna@example.com'));
    conversationId = await createConversation();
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

  async function createConversation(
    bearer = token,
    title?: string,
  ): Promise<string> {
    const { body } = await request(app.getHttpServer())
      .post('/api/conversations')
      .set('Authorization', `Bearer ${bearer}`)
      .send(title === undefined ? {} : { title })
      .expect(201);
    return body.id as string;
  }

  function api(method: 'get' | 'delete', path: string, bearer = token) {
    return request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${bearer}`);
  }

  function sendMessage(id: string, body: object, bearer = token) {
    return request(app.getHttpServer())
      .post(`/api/conversations/${id}/messages`)
      .set('Authorization', `Bearer ${bearer}`)
      .send(body);
  }

  describe('POST /api/conversations/:id/messages', () => {
    it('streams the answer, then its citations, then done', async () => {
      const documentId = await addDocument(prisma, embeddings, userId, [
        'Net interest margin was 4.1 percent in the first quarter',
      ]);

      const res = await sendMessage(conversationId, {
        content: 'What was the net interest margin?',
      }).expect(200);

      expect(res.headers['content-type']).toContain('text/event-stream');
      const events = parseSse(res.text);
      const tokens = events.filter((e) => e.event === 'token');
      expect(tokens.length).toBeGreaterThan(1);
      expect(
        tokens.map((e) => (e.data as { text: string }).text).join(''),
      ).toBe(FAKE_ANSWER);

      const [citations, done] = events.slice(tokens.length);
      expect(citations).toEqual({
        event: 'citations',
        data: [
          {
            marker: 1,
            documentId,
            title: 'Q1 2026 report',
            periodYear: 2026,
            periodQuarter: 1,
            pageNumber: 1,
            snippet: 'Net interest margin was 4.1 percent in the first quarter',
          },
        ],
      });
      expect(done).toEqual({
        event: 'done',
        data: { messageId: expect.any(String) },
      });
    });

    it('saves the question and the answer with its citations', async () => {
      await addDocument(prisma, embeddings, userId, [
        'Dividend per share was HUF 371',
      ]);

      const res = await sendMessage(conversationId, {
        content: 'What was the dividend?',
      });
      const done = parseSse(res.text).find((e) => e.event === 'done')!;

      const messages = await prisma.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'asc' },
      });
      expect(messages.map((m) => [m.role, m.content])).toEqual([
        ['USER', 'What was the dividend?'],
        ['ASSISTANT', FAKE_ANSWER],
      ]);
      expect(messages[1].id).toBe(
        (done.data as { messageId: string }).messageId,
      );
      expect(messages[1].citations).toEqual([
        expect.objectContaining({ marker: 1, pageNumber: 1 }),
      ]);
    });

    it('names the conversation after its first question only', async () => {
      const long = `What was\n the dividend? ${'x'.repeat(200)}`;
      await sendMessage(conversationId, { content: long });
      await sendMessage(conversationId, { content: 'And in 2024?' });

      const { title } = await prisma.conversation.findUniqueOrThrow({
        where: { id: conversationId },
      });
      expect(title).toMatch(/^What was the dividend\? x+…$/);
      expect(title.length).toBeLessThanOrEqual(81);
    });

    it('cites nothing when no document matches', async () => {
      const res = await sendMessage(conversationId, {
        content: 'Who is the CEO?',
      }).expect(200);

      // The fake answer still says [1], but there is no source [1] to show.
      expect(parseSse(res.text)).toContainEqual({
        event: 'citations',
        data: [],
      });
    });

    it("does not answer in another user's conversation", async () => {
      const bob = await register('bob@example.com');
      const bobsConversation = await createConversation(bob.token);

      await sendMessage(bobsConversation, { content: 'Hello?' }).expect(404);
      expect(await prisma.message.count()).toBe(0);
    });

    it('rejects an empty question and invalid filters', async () => {
      await sendMessage(conversationId, { content: '' }).expect(400);
      await sendMessage(conversationId, {
        content: 'Margin?',
        filters: { type: 'NOT_A_TYPE' },
      }).expect(400);
    });

    it('stops at the daily message limit, even after a conversation is deleted', async () => {
      // DAILY_MESSAGE_LIMIT is 3 in the e2e config.
      await sendMessage(conversationId, { content: 'First?' }).expect(200);
      await sendMessage(conversationId, { content: 'Second?' }).expect(200);
      await api('delete', `/conversations/${conversationId}`).expect(204);
      const another = await createConversation();
      await sendMessage(another, { content: 'Third?' }).expect(200);

      const res = await sendMessage(another, { content: 'Fourth?' }).expect(
        429,
      );

      // A normal JSON error, not an event stream: the limit is checked before the stream starts.
      expect(res.headers['content-type']).toContain('application/json');
      expect(res.body.message).toContain('Daily limit reached');
      expect(
        await prisma.message.count({ where: { content: 'Fourth?' } }),
      ).toBe(0);
    });

    it('requires a token', async () => {
      await request(app.getHttpServer())
        .post(`/api/conversations/${conversationId}/messages`)
        .send({ content: 'Hello?' })
        .expect(401);
    });
  });

  describe('conversations', () => {
    it('creates a conversation with a default or given title', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/conversations')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Margins' })
        .expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        title: 'Margins',
        createdAt: expect.any(String),
      });
      const { body } = await api(
        'get',
        `/conversations/${conversationId}`,
      ).expect(200);
      expect(body.title).toBe('New conversation');
    });

    it("lists only the user's own conversations, newest first", async () => {
      // Two rows created within the same millisecond would have no defined order, so make one older.
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { createdAt: new Date('2026-01-01') },
      });
      const newer = await createConversation(token, 'Newer');
      const bob = await register('bob@example.com');
      await createConversation(bob.token, "Bob's");

      const { body } = await api('get', '/conversations').expect(200);

      expect(body.map((c: { id: string }) => c.id)).toEqual([
        newer,
        conversationId,
      ]);
      expect(body[0]).not.toHaveProperty('userId');
    });

    it('returns a conversation with its messages in order', async () => {
      await addDocument(prisma, embeddings, userId, [
        'Dividend per share was HUF 371',
      ]);
      await sendMessage(conversationId, {
        content: 'What was the dividend?',
      }).expect(200);

      const { body } = await api(
        'get',
        `/conversations/${conversationId}`,
      ).expect(200);

      expect(body.messages).toEqual([
        {
          id: expect.any(String),
          role: 'USER',
          content: 'What was the dividend?',
          citations: null,
          createdAt: expect.any(String),
        },
        expect.objectContaining({
          role: 'ASSISTANT',
          content: FAKE_ANSWER,
          citations: [expect.objectContaining({ marker: 1 })],
        }),
      ]);
    });

    it('deletes a conversation with its messages', async () => {
      await sendMessage(conversationId, { content: 'Hello?' }).expect(200);

      await api('delete', `/conversations/${conversationId}`).expect(204);

      await api('get', `/conversations/${conversationId}`).expect(404);
      expect(await prisma.message.count()).toBe(0);
    });

    it("cannot read or delete another user's conversation", async () => {
      const bob = await register('bob@example.com');

      await api('get', `/conversations/${conversationId}`, bob.token).expect(
        404,
      );
      await api('delete', `/conversations/${conversationId}`, bob.token).expect(
        404,
      );
      expect(await prisma.conversation.count()).toBe(1);
    });

    it('rejects an empty title and a malformed id', async () => {
      await request(app.getHttpServer())
        .post('/api/conversations')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: '' })
        .expect(400);
      await api('get', '/conversations/not-a-uuid').expect(400);
    });
  });
});
