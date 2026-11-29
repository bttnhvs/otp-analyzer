// Extracts the metrics again from all of one user's processed reports, e.g. after the prompt changed.
// Values corrected by hand are kept. Usage (in backend/): npm run extract:metrics -- anna@example.com
import { Logger } from '@nestjs/common';
import { METRIC_DEFINITIONS } from '../metrics/metric-definitions.js';
import { MetricExtractionService } from '../metrics/metric-extraction.service.js';
import { runForUser } from './cli.js';

await runForUser('extract:metrics', async (app, userId) => {
  const results = await app.get(MetricExtractionService).extractForUser(userId);
  const logger = new Logger('extract:metrics');
  for (const { title, found } of results) {
    logger.log(
      `${title}: ${found} of ${METRIC_DEFINITIONS.length} metrics found`,
    );
  }
});
