import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// Live tests against the real chat model (npm run test:llm). They cost a few cents per run,
// so they are not part of `test` or `test:e2e`, and they skip themselves unless LLM_PROVIDER=openai.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.llm-spec.ts'],
    // A real model answer can take several seconds.
    testTimeout: 60_000,
  },
});
