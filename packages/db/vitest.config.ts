import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    /* Building the migrated PGlite database takes a few seconds; each test clones it. */
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
