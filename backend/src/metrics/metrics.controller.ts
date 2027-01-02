import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { NoDemoGuard } from '../auth/no-demo.guard.js';
import { CountryProfitService } from './country-profit.service.js';
import { ListMetricsQueryDto } from './dto/list-metrics-query.dto.js';
import { UpdateMetricDto } from './dto/update-metric.dto.js';
import { MetricsService } from './metrics.service.js';

@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly metrics: MetricsService,
    private readonly countryProfit: CountryProfitService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListMetricsQueryDto) {
    return this.metrics.list(user.id, query);
  }

  @Get('valuation')
  valuation(@CurrentUser() user: AuthUser) {
    return this.metrics.valuation(user.id);
  }

  @Get('countries')
  countries(@CurrentUser() user: AuthUser) {
    return this.countryProfit.list(user.id);
  }

  @Patch(':id')
  @UseGuards(NoDemoGuard)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMetricDto,
  ) {
    return this.metrics.update(user.id, id, dto);
  }
}
