// A separate database for the e2e tests, so they can wipe data without touching the dev database.
export const TEST_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ??
  'postgresql://otp:otp@localhost:5432/otp_analyzer_test';
