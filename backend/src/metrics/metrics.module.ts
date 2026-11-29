import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { MetricExtractionService } from './metric-extraction.service.js';

// Metric extraction now; the metrics API (query, manual correction) is added later in M5.
@Module({
  imports: [LlmModule],
  providers: [MetricExtractionService],
  exports: [MetricExtractionService],
})
export class MetricsModule {}
