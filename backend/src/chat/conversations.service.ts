import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateConversationDto } from './dto/create-conversation.dto.js';

export const DEFAULT_TITLE = 'New conversation';
const MAX_TITLE_LENGTH = 80;

// The title a conversation gets from its first question: one line, short enough for the list.
export function titleFrom(question: string): string {
  const line = question.replace(/\s+/g, ' ').trim();
  return line.length <= MAX_TITLE_LENGTH
    ? line
    : `${line.slice(0, MAX_TITLE_LENGTH).trimEnd()}…`;
}

// The fields the API returns. userId stays internal.
const conversationFields = {
  id: true,
  title: true,
  createdAt: true,
} satisfies Prisma.ConversationSelect;

const messageFields = {
  id: true,
  role: true,
  content: true,
  citations: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

// Listing, creating, reading and deleting conversations. Answering a message is in ChatService.
// Every query filters by userId: another user's conversation looks exactly like a missing one (404).
@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.conversation.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: conversationFields,
    });
  }

  create(userId: string, dto: CreateConversationDto) {
    return this.prisma.conversation.create({
      data: { userId, title: dto.title ?? DEFAULT_TITLE },
      select: conversationFields,
    });
  }

  // The conversation with all its messages, oldest first, as the thread is shown.
  async findOne(userId: string, id: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, userId },
      select: {
        ...conversationFields,
        messages: {
          // role breaks a tie in createdAt: enums sort in declaration order, so USER comes first.
          orderBy: [{ createdAt: 'asc' }, { role: 'asc' }],
          select: messageFields,
        },
      },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }
    return conversation;
  }

  // One query that checks the owner and deletes; the messages go with it (onDelete: Cascade).
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.conversation.deleteMany({
      where: { id, userId },
    });
    if (count === 0) {
      throw new NotFoundException('Conversation not found');
    }
  }
}
