import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(
    path.join(import.meta.dirname, '../../packages/db/migrations'),
  );

  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            APP_ENV: 'test',
            JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256',
            // 32 bytes of 0x07, base64. Test-only.
            ENCRYPTION_KEY: 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=',
            // 24 bytes of 0x09, base64, in Resend's whsec_ format. Test-only.
            RESEND_WEBHOOK_SECRET: 'whsec_CQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJ',
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/apply-migrations.ts'],
    },
  };
});
