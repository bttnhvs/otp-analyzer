import { Injectable, Logger } from '@nestjs/common';
import type { Document } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  COUNTRIES,
  type CountryKey,
  parseCountryTable,
  TABLE_HEADING,
} from './country-profit-table.js';

export interface CountryProfitQuarter {
  periodYear: number;
  periodQuarter: number;
  documentId: string;
  documentTitle: string;
  sourcePage: number | null; // null when the table could not be read
  total: number; // HUF bn, the sum of the countries
  countries: {
    key: CountryKey;
    name: string;
    value: number; // HUF bn
    sourceSnippet: string;
  }[]; // empty when the table could not be read
}

// The group's profit by country: read from a quarterly report after its upload, and listed for the dashboard.
@Injectable()
export class CountryProfitService {
  private readonly logger = new Logger(CountryProfitService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Reads the table from the stored text and replaces the document's rows. Returns the number of rows.
  async extract(
    document: Pick<Document, 'id' | 'type' | 'periodYear' | 'periodQuarter'>,
  ): Promise<number> {
    if (
      document.type !== 'QUARTERLY_REPORT' ||
      document.periodQuarter === null
    ) {
      return 0;
    }
    // The first one: the 2024 reports repeat the table with an older methodology.
    const chunk = await this.prisma.chunk.findFirst({
      where: { documentId: document.id, content: { contains: TABLE_HEADING } },
      orderBy: { chunkIndex: 'asc' },
      select: { pageNumber: true, content: true },
    });
    const table = parseCountryTable(chunk?.content ?? '', {
      year: document.periodYear,
      quarter: document.periodQuarter,
    });
    if (!table.ok) {
      this.logger.warn(
        `Profit by country of document ${document.id} not read: ${table.reason}`,
      );
    }
    const rows = table.ok && chunk ? table.rows : [];
    await this.prisma.$transaction([
      this.prisma.countryProfit.deleteMany({
        where: { documentId: document.id },
      }),
      this.prisma.countryProfit.createMany({
        data: rows.map((row) => ({
          documentId: document.id,
          country: row.country,
          value: row.value,
          sourcePage: chunk!.pageNumber,
          sourceSnippet: row.snippet,
        })),
      }),
    ]);
    return rows.length;
  }

  // For reports uploaded before this feature (`npm run extract:countries`).
  async extractForUser(
    userId: string,
  ): Promise<{ title: string; found: number }[]> {
    const documents = await this.prisma.document.findMany({
      where: { userId, status: 'READY', type: 'QUARTERLY_REPORT' },
      orderBy: [{ periodYear: 'asc' }, { periodQuarter: 'asc' }],
    });
    const results: { title: string; found: number }[] = [];
    for (const document of documents) {
      results.push({
        title: document.title,
        found: await this.extract(document),
      });
    }
    return results;
  }

  // One entry per quarter with a quarterly report, oldest first.
  async list(userId: string): Promise<CountryProfitQuarter[]> {
    const documents = await this.prisma.document.findMany({
      where: {
        userId,
        status: 'READY',
        type: 'QUARTERLY_REPORT',
        periodQuarter: { not: null },
      },
      orderBy: [
        { periodYear: 'asc' },
        { periodQuarter: 'asc' },
        { createdAt: 'asc' },
      ],
      select: {
        id: true,
        title: true,
        periodYear: true,
        periodQuarter: true,
        countryProfits: true,
      },
    });
    const quarters = new Map<string, CountryProfitQuarter>();
    for (const document of documents) {
      const period = `${document.periodYear}-${document.periodQuarter}`;
      // The same quarter can be there twice, e.g. in two languages: the newest report with a table counts.
      if (quarters.has(period) && document.countryProfits.length === 0) {
        continue;
      }
      const countries = COUNTRIES.flatMap(({ key, name }) => {
        const row = document.countryProfits.find((r) => r.country === key);
        return row
          ? [
              {
                key,
                name,
                value: row.value.toNumber(),
                sourceSnippet: row.sourceSnippet,
              },
            ]
          : [];
      });
      quarters.set(period, {
        periodYear: document.periodYear,
        periodQuarter: document.periodQuarter!,
        documentId: document.id,
        documentTitle: document.title,
        sourcePage: document.countryProfits[0]?.sourcePage ?? null,
        // Rounded: adding 0.1 and 0.2 gives 0.30000000000000004.
        total: Number(
          countries.reduce((sum, row) => sum + row.value, 0).toFixed(3),
        ),
        countries,
      });
    }
    return [...quarters.values()];
  }
}
