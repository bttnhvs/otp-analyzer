import { Injectable } from '@nestjs/common';
import {
  METRIC_DEFINITIONS,
  type MetricDefinition,
} from '../metrics/metric-definitions.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RetrievalFilters, RetrievedChunk } from './retrieval.service.js';

// Newest reports whose metrics are sent with a question: four years of quarterly reports.
// A limit keeps the prompt small for a user with many documents.
const MAX_DOCUMENTS = 16;

// The prompt tells the model to prefer sources that start with this line.
export const KEY_METRICS_HEADING = 'Key metrics of the whole group';

// Turns the metrics already extracted from the reports (the dashboard's values) into sources for the chat.
// A similarity search cannot tell the group's table from the same table of a subsidiary, so without these
// the model often answered a question about the bank with a figure of one part of it.
@Injectable()
export class KeyMetricsService {
  constructor(private readonly prisma: PrismaService) {}

  // One source per document and page, so a citation still points to exactly one page.
  async findSources(
    userId: string,
    filters: RetrievalFilters = {},
  ): Promise<RetrievedChunk[]> {
    const documents = await this.prisma.document.findMany({
      where: {
        userId,
        status: 'READY',
        type: filters.type,
        periodYear: { gte: filters.fromYear, lte: filters.toYear },
        metricValues: { some: { value: { not: null } } },
      },
      orderBy: [{ periodYear: 'desc' }, { periodQuarter: 'desc' }],
      take: MAX_DOCUMENTS,
      include: {
        // A value typed in by hand may have no page; it cannot be cited, so it is left out.
        metricValues: {
          where: { value: { not: null }, sourcePage: { not: null } },
          orderBy: { key: 'asc' },
        },
      },
    });

    return documents.flatMap((document) => {
      const linesByPage = new Map<number, string[]>();
      for (const { key, value, unit, sourcePage } of document.metricValues) {
        const definition = METRIC_DEFINITIONS.find((d) => d.key === key);
        if (!definition || sourcePage === null) {
          continue;
        }
        const lines = linesByPage.get(sourcePage) ?? [];
        lines.push(`${describe(definition)}: ${Number(value)} ${unit}`);
        linesByPage.set(sourcePage, lines);
      }
      return [...linesByPage].map(([pageNumber, lines]) => ({
        id: `${document.id}:metrics:${pageNumber}`,
        content: `${KEY_METRICS_HEADING}:\n${lines.join('\n')}`,
        pageNumber,
        documentId: document.id,
        title: document.title,
        periodYear: document.periodYear,
        periodQuarter: document.periodQuarter,
      }));
    });
  }
}

// Both names, so a Hungarian question finds the metric too.
function describe({ names }: MetricDefinition): string {
  return `${names.en} / ${names.hu}`;
}
