// Extracts the metrics again from all of one user's processed reports, e.g. after the prompt changed.
// Values corrected by hand are kept. Usage (in backend/): npm run extract:metrics -- anna@example.com
// Metric keys after the email limit it to those, e.g. after adding a metric: … -- anna@example.com EPS CLOSING_PRICE
import { Logger } from '@nestjs/common';
import {
  METRIC_DEFINITIONS,
  METRIC_KEYS,
} from '../metrics/metric-definitions.js';
import { MetricExtractionService } from '../metrics/metric-extraction.service.js';
import { runForUser } from './cli.js';

const logger = new Logger('extract:metrics');
const requested = process.argv.slice(3);
const keys = METRIC_KEYS.filter((key) => requested.includes(key));

if (keys.length < new Set(requested).size) {
  logger.error(`Unknown metric key. Known keys: ${METRIC_KEYS.join(', ')}`);
  process.exitCode = 1;
} else {
  await runForUser('extract:metrics', async (app, userId) => {
    const results = await app
      .get(MetricExtractionService)
      .extractForUser(userId, requested.length > 0 ? keys : METRIC_KEYS);
    for (const { title, found } of results) {
      logger.log(
        `${title}: ${found} of ${METRIC_DEFINITIONS.length} metrics found`,
      );
    }
  });
}
