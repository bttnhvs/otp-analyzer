// Reads the profit by country again from all of one user's quarterly reports. No LLM call.
// Usage (in backend/): npm run extract:countries -- anna@example.com
import { Logger } from '@nestjs/common';
import { CountryProfitService } from '../metrics/country-profit.service.js';
import { runForUser } from './cli.js';

await runForUser('extract:countries', async (app, userId) => {
  const logger = new Logger('extract:countries');
  const results = await app.get(CountryProfitService).extractForUser(userId);
  for (const { title, found } of results) {
    logger.log(`${title}: ${found} rows`);
  }
});
