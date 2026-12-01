import { defineConfig } from 'vitest/config';

// The Pages workflow passes the repository's path in BASE_PATH. Without it the build uses
// relative URLs, so a local preview works from any folder.
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  build: { target: 'es2022' },
  worker: { format: 'es' },
  // The capacity checks simulate several hours of traffic each.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
