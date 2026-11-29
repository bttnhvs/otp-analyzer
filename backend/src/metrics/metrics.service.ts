import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListMetricsQueryDto } from './dto/list-metrics-query.dto.js';
import { METRIC_KEYS } from './metric-definitions.js';
import { buildSeries, type MetricSeries } from './metric-series.js';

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
      select: {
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
      },
    });
    // Decimal → number for the JSON response; a Decimal would be serialized as a string.
    const stored = rows.map((row) => ({
      ...row,
      value: row.value === null ? null : row.value.toNumber(),
    }));
    return buildSeries(stored, keys, query.granularity);
  }
}
