import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { ListMetricsQueryDto } from './dto/list-metrics-query.dto.js';
import { MetricsService } from './metrics.service.js';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListMetricsQueryDto) {
    return this.metrics.list(user.id, query);
  }
}
