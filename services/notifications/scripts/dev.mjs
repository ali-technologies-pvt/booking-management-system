#!/usr/bin/env node
/**
 * Starts the notifications worker for local dev once the API worker is up.
 *
 * Both workers share one local database (--persist-to ../api/.wrangler/state). When `pnpm dev`
 * starts them at the same moment they race for the same SQLite files and one crashes with
 * "database is locked", so this waits for the API's /health first.
 */
import { spawn } from 'node:child_process';

const api = process.env.API_HEALTH_URL ?? 'http://localhost:8787/health';
const deadline = Date.now() + 120_000;

while (Date.now() < deadline) {
  const up = await fetch(api).then(
    (res) => res.ok,
    () => false,
  );
  if (up) break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

const child = spawn(
  'wrangler',
  ['dev', '--port', '8788', '--persist-to', '../api/.wrangler/state', ...process.argv.slice(2)],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
