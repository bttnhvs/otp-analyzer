import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { UsersModule } from '../users/users.module.js';
import { CountryProfitService } from './country-profit.service.js';
import { MetricExtractionService } from './metric-extraction.service.js';
import { MetricsController } from './metrics.controller.js';
import { MetricsService } from './metrics.service.js';

// Metric extraction (used by ingestion) and the metrics API for the dashboard.
@Module({
  // UsersModule: NoDemoGuard on PATCH /metrics/:id loads the user.
  imports: [LlmModule, UsersModule],
  controllers: [MetricsController],
  providers: [CountryProfitService, MetricExtractionService, MetricsService],
  exports: [CountryProfitService, MetricExtractionService, MetricsService],
})
export class MetricsModule {}
