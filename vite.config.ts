import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Honor an externally assigned port (e.g. preview harnesses); default 5173.
  server: { port: Number(process.env.PORT) || 5173 },
  test: {
    // Don't glob into git worktrees (spawned-task copies live under .claude/).
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
  },
});
