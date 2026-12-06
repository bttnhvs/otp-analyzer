import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IngestionService } from '../ingestion/ingestion.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { PDF_SIGNATURE } from './documents.service.js';
import type { ReportSource } from './otp-reports.js';

export interface ImportResult {
  title: string;
  outcome: 'imported' | 'skipped' | 'failed';
  // The document's status after processing, or why the import failed.
  detail: string;
}

// Downloads a file; replaceable in tests, so they never use the network.
export type Download = (url: string) => Promise<Buffer>;

const DOWNLOAD_TIMEOUT_MS = 60_000;

async function downloadWithFetch(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`download failed (${response.status})`);
  }
  return Buffer.from(await response.arrayBuffer());
}

// Loads public reports for one user without the upload form (`npm run import:reports`).
// An admin tool, so it does not count towards the user's daily upload limit.
@Injectable()
export class ReportImportService {
  private readonly logger = new Logger(ReportImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ingestion: IngestionService,
    private readonly config: ConfigService,
  ) {}

  // One report after the other: processing a report calls the AI providers, which limit requests per minute.
  async importReports(
    userId: string,
    reports: ReportSource[],
    download: Download = downloadWithFetch,
  ): Promise<ImportResult[]> {
    const results: ImportResult[] = [];
    for (const report of reports) {
      results.push(await this.importOne(userId, report, download));
    }
    return results;
  }

  private async importOne(
    userId: string,
    report: ReportSource,
    download: Download,
  ): Promise<ImportResult> {
    // Running the import again only adds what is missing, and tries the failed ones again.
    const existing = await this.prisma.document.findFirst({
      where: {
        userId,
        type: report.type,
        periodYear: report.periodYear,
        periodQuarter: report.periodQuarter,
        language: report.language,
      },
    });
    if (existing?.status === 'FAILED') {
      // Its chunks and metrics go with it (onDelete: Cascade); the file is removed separately.
      await this.prisma.document.delete({ where: { id: existing.id } });
      await this.storage.delete(existing.storagePath);
    } else if (existing) {
      return {
        title: report.title,
        outcome: 'skipped',
        detail: 'already there',
      };
    }

    let file: Buffer;
    try {
      file = await download(report.url);
    } catch (error) {
      return {
        title: report.title,
        outcome: 'failed',
        detail: error instanceof Error ? error.message : String(error),
      };
    }
    // Same checks as an upload: a PDF, not larger than MAX_UPLOAD_MB.
    if (
      file.subarray(0, PDF_SIGNATURE.length).toString('latin1') !==
      PDF_SIGNATURE
    ) {
      return { title: report.title, outcome: 'failed', detail: 'not a PDF' };
    }
    const maxBytes =
      this.config.getOrThrow<number>('MAX_UPLOAD_MB') * 1024 * 1024;
    if (file.length > maxBytes) {
      return {
        title: report.title,
        outcome: 'failed',
        detail: 'file too large',
      };
    }

    const storagePath = await this.storage.save(file, '.pdf');
    const document = await this.prisma.document.create({
      data: {
        userId,
        title: report.title,
        type: report.type,
        periodYear: report.periodYear,
        periodQuarter: report.periodQuarter,
        language: report.language,
        fileName: report.url.split('/').at(-1) ?? 'report.pdf',
        storagePath,
      },
    });
    this.logger.log(`Processing ${report.title}…`);
    // Awaited, not started in the background: the command should only end when everything is processed.
    await this.ingestion.process(document.id);
    const { status } = await this.prisma.document.findUniqueOrThrow({
      where: { id: document.id },
      select: { status: true },
    });
    return { title: report.title, outcome: 'imported', detail: status };
  }
}
