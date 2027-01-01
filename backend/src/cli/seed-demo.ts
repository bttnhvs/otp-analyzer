// Creates the shared demo user, its example rules, and loads OTP Bank's public reports for it (SPEC.md 2).
// Usage (in backend/, with DEMO_PASSWORD set in .env): npm run seed:demo
// Safe to run again: the password is updated and only missing rules and reports are added.
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { AuthService } from '../auth/auth.service.js';
import { OTP_REPORTS } from '../documents/otp-reports.js';
import { ReportImportService } from '../documents/report-import.service.js';
import { DEMO_RULES } from '../rules/demo-rules.js';
import { RulesService } from '../rules/rules.service.js';

const logger = new Logger('seed:demo');
// An application context: the app's services without the HTTP server.
const app = await NestFactory.createApplicationContext(AppModule);
try {
  const config = app.get(ConfigService);
  const password = config.get<string>('DEMO_PASSWORD');
  if (!password) {
    logger.error('Set DEMO_PASSWORD in .env first.');
    process.exitCode = 1;
  } else {
    const demo = await app
      .get(AuthService)
      .ensureDemoUser(config.getOrThrow<string>('DEMO_EMAIL'), password);
    logger.log(`Demo user: ${demo.email}`);

    const added = await app.get(RulesService).createIfNone(demo.id, DEMO_RULES);
    logger.log(`Example rules added: ${added}`);

    const results = await app
      .get(ReportImportService)
      .importReports(demo.id, OTP_REPORTS);
    for (const { title, outcome, detail } of results) {
      logger.log(`${title}: ${outcome} (${detail})`);
    }
  }
} finally {
  await app.close();
}
