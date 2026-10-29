import { tmpdir } from 'node:os';
import path from 'node:path';

// A separate database for the e2e tests, so they can wipe data without touching the dev database.
export const TEST_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ??
  'postgresql://otp:otp@localhost:5432/otp_analyzer_test';

// Uploaded files from the e2e tests go to a temporary folder, not to backend/uploads.
export const TEST_UPLOAD_DIR = path.join(tmpdir(), 'otp-analyzer-e2e-uploads');
