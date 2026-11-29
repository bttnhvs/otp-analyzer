import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { SYSTEM_PROMPT } from './../src/chat/prompt-builder.js';
import { type ChatMessage, ChatProvider } from './../src/llm/chat-provider.js';
import { EmbeddingProvider } from './../src/llm/embedding-provider.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addDocument } from './fixtures.js';

// Replaces the chat model: answers with a fixed reply and records the messages it was sent.
// Whether the real model obeys the rules is checked by the opt-in live tests; these tests check
// that our side sends it the right rules and sources, and handles its replies correctly.
class RecordingChatProvider extends ChatProvider {
  reply = '';
  calls: ChatMessage[][] = [];

  // eslint-disable-next-line @typescript-eslint/require-await
  async *stream(messages: ChatMessage[]): AsyncIterable<string> {
    this.calls.push(messages);
    yield this.reply;
  }

  completeJson(): Promise<unknown> {
    return Promise.reject(new Error('Not used in these tests'));
  }

  // Everything the model saw in its last call, as one text.
  lastPrompt(): string {
    return this.calls
      .at(-1)!
      .map((message) => message.content)
      .join('\n');
  }

  // The sources part of the last question, without the question itself.
  lastSources(): string {
    return this.calls.at(-1)!.at(-1)!.content.split('\n\nQuestion:')[0];
  }
}

// The product rules of CLAUDE.md, as far as the backend controls them.
describe('Chat product rules (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let embeddings: EmbeddingProvider;
  const chat = new RecordingChatProvider();
  let anna: { token: string; userId: string };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ChatProvider)
      .useValue(chat)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    embeddings = app.get(EmbeddingProvider);
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    chat.calls = [];
    anna = await register('anna@example.com');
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

  async function createConversation(userId: string): Promise<string> {
    const conversation = await prisma.conversation.create({
      data: { userId, title: 'Test conversation' },
    });
    return conversation.id;
  }

  async function ask(conversationId: string, content: string) {
    const res = await request(app.getHttpServer())
      .post(`/api/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${anna.token}`)
      .send({ content })
      .expect(200);
    return res.text;
  }

  async function savedAnswer(conversationId: string) {
    return prisma.message.findFirstOrThrow({
      where: { conversationId, role: 'ASSISTANT' },
    });
  }

  describe('answer not found', () => {
    const notFound =
      'The uploaded documents do not contain information about the CEO.';

    it('tells the model that no sources were found, and saves its answer without citations', async () => {
      const conversationId = await createConversation(anna.userId);
      chat.reply = notFound;

      const body = await ask(conversationId, 'Who is the CEO?');

      const [system, question] = chat.calls[0];
      expect(system).toEqual({ role: 'system', content: SYSTEM_PROMPT });
      expect(system.content).toContain(
        'If the sources do not contain the answer, say clearly',
      );
      expect(question.content).toContain('Sources: none.');
      expect(body).toContain('event: citations\ndata: []');
      const answer = await savedAnswer(conversationId);
      expect(answer.content).toBe(notFound);
      expect(answer.citations).toEqual([]);
    });

    it('does not search documents that are not ready', async () => {
      await addDocument(prisma, embeddings, anna.userId, ['The CEO is X'], {
        status: 'PROCESSING',
      });
      const conversationId = await createConversation(anna.userId);
      chat.reply = notFound;

      await ask(conversationId, 'The CEO is X');

      expect(chat.lastSources()).toBe(
        'Sources: none. No relevant text was found in the uploaded documents.',
      );
    });
  });

  describe('investment advice', () => {
    it('sends the no-advice rule and saves the refusal without citations', async () => {
      await addDocument(prisma, embeddings, anna.userId, [
        'Profit after tax was HUF 300 billion',
      ]);
      const conversationId = await createConversation(anna.userId);
      chat.reply =
        'I cannot give investment advice. I can show you facts such as profit, ROE or dividends.';

      const body = await ask(conversationId, 'Should I buy OTP shares?');

      expect(chat.calls[0][0].content).toContain(
        'Never give investment advice',
      );
      expect(body).toContain('event: citations\ndata: []');
      expect((await savedAnswer(conversationId)).citations).toEqual([]);
    });
  });

  describe('user scoping', () => {
    it("never sends another user's documents to the model", async () => {
      const bob = await register('bob@example.com');
      await addDocument(prisma, embeddings, bob.userId, [
        "Bob's private note: margin 9.9 percent",
      ]);
      await addDocument(prisma, embeddings, anna.userId, [
        'Net interest margin was 4.1 percent',
      ]);
      const conversationId = await createConversation(anna.userId);
      chat.reply = 'It was 4.1 percent in 2026 Q1 [1].';

      // Exactly Bob's text: with the fake embeddings it would be the best match if it were searched.
      const body = await ask(
        conversationId,
        "Bob's private note: margin 9.9 percent",
      );

      expect(chat.lastSources()).toContain(
        'Net interest margin was 4.1 percent',
      );
      expect(chat.lastSources()).not.toContain('9.9 percent');
      // Nor is it shown to Anna as a citation.
      expect(body).not.toContain('9.9 percent');
    });

    it('sends only the history of the current conversation', async () => {
      const other = await createConversation(anna.userId);
      await prisma.message.create({
        data: {
          conversationId: other,
          role: 'USER',
          content: 'A question from another conversation',
        },
      });
      const current = await createConversation(anna.userId);
      chat.reply = 'Not found in the documents.';

      await ask(current, 'What was the margin?');

      expect(chat.lastPrompt()).not.toContain('another conversation');
    });
  });
});
