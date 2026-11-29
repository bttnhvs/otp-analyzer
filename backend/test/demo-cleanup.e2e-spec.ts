import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from './../src/app.module.js';
import {
  DEMO_CONVERSATION_TTL_MS,
  DemoCleanupService,
} from './../src/chat/demo-cleanup.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Demo conversation cleanup (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cleanup: DemoCleanupService;
  const now = new Date('2026-12-01T12:00:00Z');

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    cleanup = app.get(DemoCleanupService);
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  // A conversation of the user with one message, created the given time before `now`.
  async function conversation(userId: string, ageMs: number, title: string) {
    await prisma.conversation.create({
      data: {
        userId,
        title,
        createdAt: new Date(now.getTime() - ageMs),
        messages: { create: { role: 'USER', content: `${title}?` } },
      },
    });
  }

  function user(email: string, isDemo: boolean) {
    return prisma.user.create({
      data: { email, passwordHash: 'not-used', isDemo },
    });
  }

  it("deletes the demo user's conversations older than 24 hours, with their messages", async () => {
    const demo = await user('demo@example.com', true);
    const hour = 60 * 60 * 1000;
    await conversation(demo.id, DEMO_CONVERSATION_TTL_MS + hour, 'old');
    await conversation(demo.id, DEMO_CONVERSATION_TTL_MS - hour, 'recent');
    await prisma.usageEvent.create({
      data: { userId: demo.id, kind: 'CHAT_MESSAGE' },
    });

    expect(await cleanup.deleteOldDemoConversations(now)).toBe(1);

    const left = await prisma.conversation.findMany({
      select: { title: true },
    });
    expect(left).toEqual([{ title: 'recent' }]);
    expect(await prisma.message.count({ where: { content: 'old?' } })).toBe(0);
    // The message limit still counts the deleted conversation's question.
    expect(await prisma.usageEvent.count()).toBe(1);
  });

  it("never deletes a registered user's conversations", async () => {
    const anna = await user('anna@example.com', false);
    await conversation(anna.id, 30 * DEMO_CONVERSATION_TTL_MS, 'old');

    expect(await cleanup.deleteOldDemoConversations(now)).toBe(0);
    expect(await prisma.conversation.count()).toBe(1);
  });
});
