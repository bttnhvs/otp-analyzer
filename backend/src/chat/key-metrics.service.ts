import { Injectable } from '@nestjs/common';
import {
  METRIC_DEFINITIONS,
  type MetricDefinition,
} from '../metrics/metric-definitions.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RetrievalFilters, RetrievedChunk } from './retrieval.service.js';
import { findQuarters } from './search-question.js';

// Newest reports whose metrics are sent with a question: four years of quarterly reports.
// A limit keeps the prompt small for a user with many documents.
const MAX_DOCUMENTS = 16;

// Reports whose main table is sent with a question. Each is a full page, so only a few.
const MAX_MAIN_PAGES = 4;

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

  // The page with the group's main table, from the reports of the quarters named in the question, or from the
  // newest report. It has many more figures than the ten metrics (total income, fees, deposits…), but the
  // search often missed it: a page full of numbers resembles no question. It is the page most of the
  // extracted metrics were found on.
  async findMainPages(
    userId: string,
    question: string,
    filters: RetrievalFilters = {},
  ): Promise<RetrievedChunk[]> {
    const quarters = findQuarters(question);
    const documents = await this.prisma.document.findMany({
      where: {
        userId,
        status: 'READY',
        type: filters.type,
        periodYear: { gte: filters.fromYear, lte: filters.toYear },
        metricValues: { some: { sourcePage: { not: null } } },
        // Prisma reads an empty OR as "no rows", so it is left out when no quarter is named.
        ...(quarters.length > 0 && {
          OR: quarters.map(({ year, quarter }) => ({
            periodYear: year,
            periodQuarter: quarter,
          })),
        }),
      },
      orderBy: [{ periodYear: 'desc' }, { periodQuarter: 'desc' }],
      take: quarters.length > 0 ? MAX_MAIN_PAGES : 1,
      include: {
        metricValues: {
          where: { sourcePage: { not: null } },
          select: { sourcePage: true },
        },
      },
    });

    const pages = await Promise.all(
      documents.map(async (document) => {
        const pageNumber = mostFrequent(
          document.metricValues.flatMap(({ sourcePage }) => sourcePage ?? []),
        );
        const chunks = await this.prisma.chunk.findMany({
          where: { documentId: document.id, pageNumber },
          orderBy: { chunkIndex: 'asc' },
          select: { id: true, content: true, pageNumber: true },
        });
        return chunks.map((chunk) => ({
          ...chunk,
          documentId: document.id,
          title: document.title,
          periodYear: document.periodYear,
          periodQuarter: document.periodQuarter,
        }));
      }),
    );
    return pages.flat();
  }
}

// The page most of the values come from, or undefined without values.
function mostFrequent(pages: number[]): number | undefined {
  const counts = new Map<number, number>();
  for (const page of pages) {
    counts.set(page, (counts.get(page) ?? 0) + 1);
  }
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];
}

// Both names, so a Hungarian question finds the metric too.
function describe({ names }: MetricDefinition): string {
  return `${names.en} / ${names.hu}`;
}
