#!/usr/bin/env node
/**
 * Creates (or resets the password of) a Super Admin Portal account.
 *
 *   pnpm --filter @platform/api admin:create --email you@company.com --name "Your Name" [--remote]
 *
 * The password is asked for in the terminal, never passed on the command line, so it does
 * not end up in shell history. Uses the same PBKDF2 format as the API (src/lib/password.ts).
 */
import { execFileSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    remote: { type: 'boolean', default: false },
  },
});

const email = (values.email ?? '').trim().toLowerCase();
const name = (values.name ?? '').trim();
if (!/^[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+$/.test(email)) fail('Give a valid --email');
if (name.length < 2 || name.length > 80) fail('Give a --name between 2 and 80 characters');

const password = await ask('Password (at least 12 characters): ');
if (password.length < 12) fail('Use at least 12 characters');
if ((await ask('Type it again: ')) !== password) fail('The two passwords do not match');

const hash = await hashPassword(password);
const id = ulid();
const quote = (text) => "'" + text.replaceAll("'", "''") + "'";
const sql =
  'INSERT INTO platform_admins (id, email, name, password_hash) VALUES (' +
  [quote(id), quote(email), quote(name), quote(hash)].join(', ') +
  ') ON CONFLICT(email) DO UPDATE SET name = excluded.name, password_hash = excluded.password_hash;';

execFileSync(
  'npx',
  [
    'wrangler',
    'd1',
    'execute',
    'booking-db',
    values.remote ? '--remote' : '--local',
    '--command',
    sql,
  ],
  { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' },
);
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

function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // Hide what is typed: only the question itself is written out.
    rl._writeToOutput = (text) => {
      if (text.includes(question)) process.stdout.write(question);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}
