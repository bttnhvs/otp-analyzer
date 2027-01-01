import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListMetricsQueryDto } from './dto/list-metrics-query.dto.js';
import { UpdateMetricDto } from './dto/update-metric.dto.js';
import { METRIC_KEYS } from './metric-definitions.js';
import {
  buildSeries,
  toPoint,
  type MetricPoint,
  type MetricSeries,
  type StoredMetric,
} from './metric-series.js';
import {
  buildValuation,
  VALUATION_KEYS,
  type ValuationPoint,
} from './valuation.js';

// The MetricValue and document fields a dashboard point needs.
const STORED_METRIC_SELECT = {
  id: true,
  key: true,
  value: true,
  sourcePage: true,
  sourceSnippet: true,
  manuallyEdited: true,
  document: {
    select: {
      id: true,
      title: true,
      type: true,
      periodYear: true,
      periodQuarter: true,
      createdAt: true,
    },
  },
} satisfies Prisma.MetricValueSelect;

type MetricRow = Prisma.MetricValueGetPayload<{
  select: typeof STORED_METRIC_SELECT;
}>;

@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  // The dashboard's time series: one series per metric, one point per period.
  async list(
    userId: string,
    query: ListMetricsQueryDto,
  ): Promise<MetricSeries[]> {
    const keys = query.keys ?? METRIC_KEYS;
    const rows = await this.prisma.metricValue.findMany({
      where: {
        key: { in: keys },
        // MetricValue has no userId; it belongs to the user through its document.
        document: {
          userId,
          periodQuarter: query.granularity === 'quarter' ? { not: null } : null,
          periodYear: { gte: query.fromYear, lte: query.toYear },
        },
      },
      select: STORED_METRIC_SELECT,
    });
    return buildSeries(rows.map(toStored), keys, query.granularity);
  }

  // P/B and P/E by quarter. Built from the same series as the dashboard, so a corrected value counts here too.
  async valuation(userId: string): Promise<ValuationPoint[]> {
    return buildValuation(
      await this.list(userId, {
        granularity: 'quarter',
        keys: [...VALUATION_KEYS],
      }),
    );
  }

  // Manual correction (SPEC.md 5.4). The source page and snippet stay: they show what the report said,
  // and manuallyEdited tells the dashboard that the value differs from it on purpose.
  // A corrected value is kept when the extraction runs again (MetricExtractionService).
  async update(
    userId: string,
    id: string,
    dto: UpdateMetricDto,
  ): Promise<MetricPoint> {
    await this.findOwned(userId, id);
    const row = await this.prisma.metricValue.update({
      where: { id },
      data: { value: dto.value, manuallyEdited: true },
      select: STORED_METRIC_SELECT,
    });
    return toPoint(toStored(row));
  }

  // Another user's metric looks exactly like a missing one (404), like documents.
  private async findOwned(userId: string, id: string): Promise<void> {
    const metric = await this.prisma.metricValue.findFirst({
      where: { id, document: { userId } },
      select: { id: true },
    });
    if (!metric) {
      throw new NotFoundException('Metric not found');
    }
  }
}

// Decimal → number for the JSON response; a Decimal would be serialized as a string.
function toStored(row: MetricRow): StoredMetric {
  return { ...row, value: row.value === null ? null : row.value.toNumber() };
}
