import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { MetricExtractionService } from './metric-extraction.service.js';
import { MetricsController } from './metrics.controller.js';
import { MetricsService } from './metrics.service.js';

// Metric extraction (used by ingestion) and the metrics API for the dashboard.
@Module({
  imports: [LlmModule],
  controllers: [MetricsController],
  providers: [MetricExtractionService, MetricsService],
  exports: [MetricExtractionService],
})
export class MetricsModule {}
