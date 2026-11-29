import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { TEST_DATABASE_URL, TEST_UPLOAD_DIR } from './test/test-database.js';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // All e2e files share one test database and wipe it between tests, so they must not run at the same time.
    fileParallelism: false,
    // Variables already in the environment win over backend/.env, so this overrides it for the tests.
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      // Never call a paid or rate-limited AI service from e2e tests, whatever backend/.env says.
      LLM_PROVIDER: 'fake',
      EMBEDDING_PROVIDER: 'fake',
      UPLOAD_DIR: TEST_UPLOAD_DIR,
      // Small limit, so the "file too large" case does not need a 50 MB test file.
      MAX_UPLOAD_MB: '1',
      DAILY_UPLOAD_LIMIT: '2',
      DAILY_MESSAGE_LIMIT: '3',
      DEMO_DAILY_MESSAGE_LIMIT: '1',
    },
  },
});
