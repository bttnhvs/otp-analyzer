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
    conversationId = await createConversation(userId);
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

  // Conversation endpoints come in a later step; until then tests create the row directly.
  async function createConversation(ownerId: string): Promise<string> {
    const conversation = await prisma.conversation.create({
      data: { userId: ownerId, title: 'Test conversation' },
    });
    return conversation.id;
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
      const bobsConversation = await createConversation(bob.userId);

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

    it('requires a token', async () => {
      await request(app.getHttpServer())
        .post(`/api/conversations/${conversationId}/messages`)
        .send({ content: 'Hello?' })
        .expect(401);
    });
  });
});
