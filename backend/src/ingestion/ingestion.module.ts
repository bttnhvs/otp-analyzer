import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { MetricsModule } from '../metrics/metrics.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { IngestionService } from './ingestion.service.js';
import { PdfTextExtractor } from './pdf-text-extractor.js';

// Turns uploaded documents into searchable chunks (extraction, chunking, embedding), then extracts metrics.
@Module({
  imports: [StorageModule, LlmModule, MetricsModule],
  providers: [IngestionService, PdfTextExtractor],
  exports: [IngestionService],
})
export class IngestionModule {}
