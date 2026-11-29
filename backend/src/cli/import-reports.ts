// Downloads OTP Bank's public quarterly reports and processes them for one user.
// Usage (in backend/): npm run import:reports -- anna@example.com
import { Logger } from '@nestjs/common';
import { OTP_REPORTS } from '../documents/otp-reports.js';
import { ReportImportService } from '../documents/report-import.service.js';
import { runForUser } from './cli.js';

await runForUser('import:reports', async (app, userId) => {
  const results = await app
    .get(ReportImportService)
    .importReports(userId, OTP_REPORTS);
  const logger = new Logger('import:reports');
  for (const { title, outcome, detail } of results) {
    logger.log(`${title}: ${outcome} (${detail})`);
  }
});
