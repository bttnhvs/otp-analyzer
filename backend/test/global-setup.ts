import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './test-database.js';

// Runs once before all e2e tests: brings the test database up to the latest migration.
// `migrate deploy` only applies pending migrations and creates the database if it is missing.
// The URL is passed explicitly: `test.env` in the vitest config does not reach this setup step.
export default function setup() {
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
