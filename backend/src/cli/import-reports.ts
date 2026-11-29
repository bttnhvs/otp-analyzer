// Downloads OTP Bank's public quarterly reports and processes them for one user.
// Usage (in backend/): npm run import:reports -- anna@example.com
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { OTP_REPORTS } from '../documents/otp-reports.js';
import { ReportImportService } from '../documents/report-import.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const logger = new Logger('ImportReports');
const email = process.argv[2];
if (!email) {
  logger.error('Usage: npm run import:reports -- <email of a registered user>');
  process.exit(1);
}

// An application context: the app's services without the HTTP server.
const app = await NestFactory.createApplicationContext(AppModule);
try {
  const user = await app
    .get(PrismaService)
    .user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    logger.error(`No user with email ${email}. Register in the app first.`);
    process.exitCode = 1;
  } else {
    const results = await app
      .get(ReportImportService)
      .importReports(user.id, OTP_REPORTS);
    for (const { title, outcome, detail } of results) {
      logger.log(`${title}: ${outcome} (${detail})`);
    }
  }
} finally {
  await app.close();
}
