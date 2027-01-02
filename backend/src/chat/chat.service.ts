import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatProvider } from '../llm/chat-provider.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsageService } from '../users/usage.service.js';
import { UsersService } from '../users/users.service.js';
import { type Citation, extractCitations } from './citations.js';
import type { SendMessageDto } from './dto/send-message.dto.js';
import { DEFAULT_TITLE, titleFrom } from './conversations.service.js';
import { KeyMetricsService } from './key-metrics.service.js';
import { buildPrompt, MAX_HISTORY_MESSAGES } from './prompt-builder.js';
import { RetrievalService } from './retrieval.service.js';

// The events of the answer stream (ARCHITECTURE.md 4). The controller writes them as Server-Sent Events.
export type ChatEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'citations'; data: Citation[] }
  | { type: 'done'; data: { messageId: string } };

// Answers a question from the user's documents (ARCHITECTURE.md 5.2).
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly retrieval: RetrievalService,
    private readonly keyMetrics: KeyMetricsService,
    private readonly chat: ChatProvider,
    private readonly usage: UsageService,
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  // Called before the stream starts, so these errors still get a normal JSON response:
  // 404 for a wrong or foreign id (its existence is not revealed), 429 at the daily message limit.
  async assertCanAnswer(userId: string, conversationId: string): Promise<void> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }
    // The shared demo account has a stricter limit, because every visitor uses it.
    const user = await this.users.findById(userId);
    const limit = this.config.getOrThrow<number>(
      user?.isDemo ? 'DEMO_DAILY_MESSAGE_LIMIT' : 'DAILY_MESSAGE_LIMIT',
    );
    // Counted when the answer starts, even if it later fails or is aborted: the model call is paid for anyway.
    await this.usage.consume(userId, 'CHAT_MESSAGE', limit);
  }

  // An async generator: the caller receives each event as soon as it is ready.
  // Aborting the signal (the client disconnected) stops the model call and skips saving.
  async *answer(
    userId: string,
    conversationId: string,
    dto: SendMessageDto,
    signal?: AbortSignal,
  ): AsyncGenerator<ChatEvent> {
    const askedAt = new Date();

    // The newest messages, turned back into oldest-first order for the prompt.
    const history = await this.prisma.message.findMany({
      where: { conversationId, conversation: { userId } },
      // role breaks a tie in createdAt (see ConversationsService.findOne).
      orderBy: [{ createdAt: 'desc' }, { role: 'desc' }],
      take: MAX_HISTORY_MESSAGES,
      select: { role: true, content: true },
    });
    history.reverse();

    // The sources of the answer: text found by the search, the main table of the group, then the metrics
    // extracted from the reports. The search may have found the main table too; it is sent once.
    const found = await this.retrieval.search(userId, dto.content, dto.filters);
    const mainPages = await this.keyMetrics.findMainPages(
      userId,
      dto.content,
      dto.filters,
    );
    const foundIds = new Set(found.map(({ id }) => id));
    const chunks = [
      ...found,
      ...mainPages.filter(({ id }) => !foundIds.has(id)),
      ...(await this.keyMetrics.findSources(userId, dto.filters)),
    ];
    const messages = buildPrompt({ question: dto.content, chunks, history });

    let answer = '';
    for await (const text of this.chat.stream(messages, signal)) {
      answer += text;
      yield { type: 'token', data: { text } };
    }

    const citations = extractCitations(answer, chunks);
    yield { type: 'citations', data: citations };

    // A provider may finish its last piece after the abort; never save a pair nobody received.
    signal?.throwIfAborted();
    // Question and answer are saved together, only once the answer is complete.
    // createdAt is set explicitly, so the question always sorts before its answer.
    const [, saved] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          conversationId,
          role: 'USER',
          content: dto.content,
          createdAt: askedAt,
        },
      }),
      this.prisma.message.create({
        data: {
          conversationId,
          role: 'ASSISTANT',
          content: answer,
          citations: citations.map((citation) => ({ ...citation })),
          createdAt: new Date(),
        },
      }),
      // The first question names the conversation; a title given by the user is kept.
      this.prisma.conversation.updateMany({
        where: { id: conversationId, userId, title: DEFAULT_TITLE },
        data: { title: titleFrom(dto.content) },
      }),
    ]);
    yield { type: 'done', data: { messageId: saved.id } };
  }
}
