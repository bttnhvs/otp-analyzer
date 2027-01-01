import { Test } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { AppModule } from './../src/app.module.js';
import type { ReportSource } from './../src/documents/otp-reports.js';
import { ReportImportService } from './../src/documents/report-import.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { StorageService } from './../src/storage/storage.service.js';
import { makePdf } from './make-pdf.js';
import { TEST_UPLOAD_DIR } from './test-database.js';

function report(quarter: number): ReportSource {
  return {
    title: `OTP Bank ${quarter}Q 2026 results`,
    type: 'QUARTERLY_REPORT',
    periodYear: 2026,
    periodQuarter: quarter,
    language: 'en',
    url: `https://example.com/OTP_2026${quarter}Q_e_final.pdf`,
  };
}

describe('Report import (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let importer: ReportImportService;
  let userId: string;
  // Enough text per page to pass the "has a text layer" check of the ingestion.
  const pdf = makePdf([
    ['OTP Bank quarterly report', 'Consolidated profit after tax 482,738'],
    ['Net interest income 1,068,678', 'ROE 17.5%'],
  ]);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    importer = app.get(ReportImportService);
  });

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await prisma.user.deleteMany();
    await rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
    await mkdir(TEST_UPLOAD_DIR, { recursive: true });
    const user = await prisma.user.create({
      data: { email: 'anna@example.com', passwordHash: 'not-used' },
    });
    userId = user.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('downloads and processes each report for the user', async () => {
    const download = vi.fn().mockResolvedValue(pdf);

    const results = await importer.importReports(
      userId,
      [report(1), report(2)],
      download,
    );

    expect(results).toEqual([
      {
        title: 'OTP Bank 1Q 2026 results',
        outcome: 'imported',
        detail: 'READY',
      },
      {
        title: 'OTP Bank 2Q 2026 results',
        outcome: 'imported',
        detail: 'READY',
      },
    ]);
    expect(download).toHaveBeenCalledWith(
      'https://example.com/OTP_20261Q_e_final.pdf',
    );
    const documents = await prisma.document.findMany({
      where: { userId },
      orderBy: { periodQuarter: 'asc' },
    });
    expect(documents.map((d) => [d.periodQuarter, d.fileName])).toEqual([
      [1, 'OTP_20261Q_e_final.pdf'],
      [2, 'OTP_20262Q_e_final.pdf'],
    ]);
    // Processing includes the metric extraction: 10 metrics per report.
    expect(await prisma.metricValue.count()).toBe(20);
  });

  it('skips reports the user already has, so it can run again', async () => {
    const download = vi.fn().mockResolvedValue(pdf);
    await importer.importReports(userId, [report(1)], download);

    const results = await importer.importReports(
      userId,
      [report(1), report(2)],
      download,
    );

    expect(results.map((r) => r.outcome)).toEqual(['skipped', 'imported']);
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('imports a report again when its earlier processing failed', async () => {
    const oldFile = await app.get(StorageService).save(pdf, '.pdf');
    await prisma.document.create({
      data: {
        userId,
        title: 'OTP Bank 1Q 2026 results',
        type: 'QUARTERLY_REPORT',
        periodYear: 2026,
        periodQuarter: 1,
        language: 'en',
        fileName: 'OTP_20261Q_e_final.pdf',
        storagePath: oldFile,
        status: 'FAILED',
      },
    });

    const results = await importer.importReports(
      userId,
      [report(1)],
      vi.fn().mockResolvedValue(pdf),
    );

    expect(results).toEqual([
      expect.objectContaining({ outcome: 'imported', detail: 'READY' }),
    ]);
    const documents = await prisma.document.findMany({ where: { userId } });
    expect(documents.map((d) => d.status)).toEqual(['READY']);
    // The failed document's file is gone; only the new one is stored.
    expect(await readdir(TEST_UPLOAD_DIR)).toEqual([documents[0].storagePath]);
  });

  it('reports a failed download or a file that is not a PDF, and goes on', async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error('download failed (404)'))
      .mockResolvedValueOnce(Buffer.from('<html>Not found</html>'))
      .mockResolvedValueOnce(pdf);

    const results = await importer.importReports(
      userId,
      [report(1), report(2), report(3)],
      download,
    );

    expect(results).toEqual([
      expect.objectContaining({
        outcome: 'failed',
        detail: 'download failed (404)',
      }),
      expect.objectContaining({ outcome: 'failed', detail: 'not a PDF' }),
      expect.objectContaining({ outcome: 'imported', detail: 'READY' }),
    ]);
    expect(await prisma.document.count()).toBe(1);
  });
});
