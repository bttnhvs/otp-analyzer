import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { type ChatMessage, ChatProvider } from './../src/llm/chat-provider.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Replaces the chat model: streams one piece, then either fails or waits until it is aborted.
class ControllableChatProvider extends ChatProvider {
  mode: 'fail' | 'wait-for-abort' = 'fail';
  // Resolves when a stream sees its abort signal, so a test can wait for the server to react.
  aborted = Promise.withResolvers<void>();

  async *stream(
    _messages: ChatMessage[],
    signal?: AbortSignal,
  ): AsyncIterable<string> {
    yield 'The first words';
    if (this.mode === 'fail') {
      throw new Error('The model is unavailable');
    }
    await new Promise<never>((_resolve, reject) => {
      signal?.addEventListener('abort', () => {
        this.aborted.resolve();
        reject(signal.reason as Error);
      });
    });
  }

  completeJson(): Promise<unknown> {
    return Promise.reject(new Error('Not used in these tests'));
  }
}

// ARCHITECTURE.md 5.2: an interrupted or failed answer saves neither the question nor the answer.
describe('Chat interruptions (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const chat = new ControllableChatProvider();
  let token: string;
  let conversationId: string;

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
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    chat.aborted = Promise.withResolvers<void>();

    const { body } = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'anna@example.com', password: 'secret-password' })
      .expect(201);
    token = body.accessToken;
    const conversation = await prisma.conversation.create({
      data: { userId: body.user.id, title: 'Test conversation' },
    });
    conversationId = conversation.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('sends an error event and saves nothing when the model fails', async () => {
    chat.mode = 'fail';

    const res = await request(app.getHttpServer())
      .post(`/api/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'What was the margin?' })
      .expect(200);

    expect(res.text).toContain('event: token');
    // The general message only; the technical reason stays in the server log.
    expect(res.text).toContain(
      'event: error\ndata: {"message":"The answer could not be generated. Please try again."}',
    );
    expect(res.text).not.toContain('The model is unavailable');
    expect(res.text).not.toContain('event: done');
    expect(await prisma.message.count()).toBe(0);
  });

  it('aborts the model call and saves nothing when the client disconnects', async () => {
    chat.mode = 'wait-for-abort';
    // A real HTTP connection the test can close mid-stream, which supertest cannot do.
    await app.listen(0);
    const url = `${await app.getUrl()}/api/conversations/${conversationId}/messages`;
    const client = new AbortController();

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'What was the margin?' }),
      signal: client.signal,
    });
    const reader = response.body!.getReader();
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toContain('The first words');

    client.abort(); // like closing the browser tab
    await chat.aborted.promise;

    expect(await prisma.message.count()).toBe(0);
  });
});
