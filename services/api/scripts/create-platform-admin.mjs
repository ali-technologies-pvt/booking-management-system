#!/usr/bin/env node
/**
 * Creates (or resets the password of) a Super Admin Portal account.
 *
 *   pnpm --filter @platform/api admin:create --email you@company.com --name "Your Name" [--remote]
 *     [--config wrangler.production.jsonc]
 *
 * The password is asked for in the terminal, never passed on the command line, so it does
 * not end up in shell history. Uses the same PBKDF2 format as the API (src/lib/password.ts).
 */
import { execFileSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    remote: { type: 'boolean', default: false },
    // e.g. wrangler.production.jsonc, written by scripts/deploy-cloudflare.mjs
    config: { type: 'string' },
  },
});

const email = (values.email ?? '').trim().toLowerCase();
const name = (values.name ?? '').trim();
if (!/^[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+$/.test(email)) fail('Give a valid --email');
if (name.length < 2 || name.length > 80) fail('Give a --name between 2 and 80 characters');

/** One terminal reader for both questions, so typed (or pasted) lines are never lost. */
let reader;
const password = await ask('Password (at least 12 characters): ');
if (password.length < 12) fail('Use at least 12 characters');
if ((await ask('Type it again: ')) !== password) fail('The two passwords do not match');

reader?.close();
const hash = await hashPassword(password);
const id = ulid();
const quote = (text) => "'" + text.replaceAll("'", "''") + "'";
const sql =
  'INSERT INTO platform_admins (id, email, name, password_hash) VALUES (' +
  [quote(id), quote(email), quote(name), quote(hash)].join(', ') +
  ') ON CONFLICT(email) DO UPDATE SET name = excluded.name, password_hash = excluded.password_hash;';

// The SQL goes through a file and wrangler runs straight from node, with no shell in between:
// a Windows shell would split the SQL at its spaces ("Unknown arguments: INTO, ...").
const wrangler = join(
  dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
  'bin',
  'wrangler.js',
);
const dir = mkdtempSync(join(tmpdir(), 'platform-admin-'));
const file = join(dir, 'admin.sql');
writeFileSync(file, sql);
try {
  execFileSync(
    process.execPath,
    [
      wrangler,
      'd1',
      'execute',
      'booking-db',
      values.remote ? '--remote' : '--local',
      '--file',
      file,
      ...(values.config ? ['--config', values.config] : []),
      '--yes',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
} catch {
  fail('Could not save the admin. See the wrangler message above.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(
  'Super admin ' + email + ' is ready (' + (values.remote ? 'production' : 'local') + ' database).',
);

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function hashPassword(plain) {
  const iterations = 100_000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(plain),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
  const b64 = (bytes) => Buffer.from(bytes).toString('base64');
  return ['pbkdf2', iterations, b64(salt), b64(new Uint8Array(bits))].join('$');
}

/** ULID-shaped id: 26 Crockford base32 characters, time first so newer ids sort later. */
function ulid() {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let time = Date.now();
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    out = alphabet[time % 32] + out;
    time = Math.floor(time / 32);
  }
  const random = crypto.getRandomValues(new Uint8Array(16));
  for (let i = 0; i < 16; i += 1) out += alphabet[random[i] % 32];
  return out;
}

/**
 * Asks without echoing what is typed. One reader serves both questions and queues lines, so a
 * fast typist or a paste never loses the second answer.
 */
function ask(question) {
  if (!reader) {
    reader = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    reader.lines = [];
    reader.waiting = null;
    reader.on('line', (line) => {
      if (reader.waiting) {
        const resolve = reader.waiting;
        reader.waiting = null;
        process.stdout.write('\n');
        resolve(line);
      } else reader.lines.push(line);
    });
    reader.on('close', () => {
      if (reader.waiting) fail('\nNo password was typed. Run the command again in a terminal.');
    });
  }
  const rl = reader;
  // Hide what is typed: only the question itself is written out.
  rl._writeToOutput = () => {};
  process.stdout.write(question);
  if (rl.lines.length > 0) {
    process.stdout.write('\n');
    return Promise.resolve(rl.lines.shift());
  }
  return new Promise((resolve) => {
    rl.waiting = resolve;
  });
}
