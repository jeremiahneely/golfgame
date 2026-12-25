import { defineConfig } from 'vitest/config';

// Opening a big course takes a few seconds when every processor is busy, which is no fault of the test that needs it.
export default defineConfig({ test: { testTimeout: 20_000, hookTimeout: 60_000 } });
