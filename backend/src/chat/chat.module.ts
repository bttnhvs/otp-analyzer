import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { RetrievalService } from './retrieval.service.js';

// Conversations, retrieval, prompt building and streaming answers (ARCHITECTURE.md 2).
@Module({
  imports: [LlmModule],
  providers: [RetrievalService],
})
export class ChatModule {}
