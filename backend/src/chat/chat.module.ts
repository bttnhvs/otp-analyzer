import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { UsersModule } from '../users/users.module.js';
import { ChatService } from './chat.service.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsService } from './conversations.service.js';
import { DemoCleanupService } from './demo-cleanup.service.js';
import { KeyMetricsService } from './key-metrics.service.js';
import { RetrievalService } from './retrieval.service.js';

// Conversations, retrieval, prompt building and streaming answers (ARCHITECTURE.md 2).
@Module({
  imports: [LlmModule, UsersModule],
  controllers: [ConversationsController],
  providers: [
    ChatService,
    ConversationsService,
    KeyMetricsService,
    RetrievalService,
    DemoCleanupService,
  ],
})
export class ChatModule {}
