#!/usr/bin/env node
/**
 * Puts the whole platform live on the Cloudflare account wrangler is signed in to.
 *
 *   npx wrangler login        (once, opens the browser)
 *   pnpm deploy:cloudflare --domain booking.example.com --website website.example.com
 *
 * With --domain every portal lives on that one address (it must be on this Cloudflare account):
 *   /           Business Portal (sign-in)  /admin     Super Admin Portal
 *   /b/<name>   each business's booking    /api       API
 * With --website the Seralia marketing website lives on its own address; its Log in and Start
 * free buttons lead to the --domain address. Cloudflare adds the DNS records for both.
 * Without --domain, each portal gets its own workers.dev address.
 *
 * Safe to run again: it reuses the database, queues and secrets it already made, applies new
 * migrations and redeploys everything. Without a custom domain the portals live on the
 * account's free workers.dev address, and each business's booking link is
 * https://booking-client.<account>.workers.dev/?tenant=<link name>.
 *
 * Secrets are made here and stored straight in Cloudflare. A copy goes to
 * .secrets/production.txt (never committed): keep it in a password manager. Losing
 * ENCRYPTION_KEY means every business reconnects WhatsApp, SMS and payments.
 *
 * Client emails: Brevo (free, 300 a day) or Resend. Authenticate the sending domain there,
 * then add one line to .secrets/production.txt and run this again:
 *   BREVO_API_KEY=xkeysib-...     (used when present)
 *   RESEND_API_KEY=re_...
 * The sender defaults to bookings@<your domain without its first part>, e.g.
 * bookings@quickslogix.com for booking.quickslogix.com; change it with --email-from.
 * With a Full access key, this also checks the domain is verified and sets up the bounce and
 * spam-report webhook (RESEND_WEBHOOK_SECRET is saved next to the key).
 */
import { execFileSync } from 'node:child_process';
import { randomBytes, webcrypto } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    domain: { type: 'string' },
    website: { type: 'string' },
    'email-from': { type: 'string' },
  },
});
const hostOf = (value) =>
  value
    ?.trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
const isHost = (value) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value);
const domain = hostOf(args.domain);
if (domain !== undefined && !isHost(domain)) {
  console.error('Give --domain like booking.example.com');
  process.exit(1);
}
const website = hostOf(args.website);
if (website !== undefined && (!isHost(website) || !domain || website === domain)) {
  console.error('Give --website like website.example.com, together with a different --domain');
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = join(root, 'services', 'api');
const notificationsDir = join(root, 'services', 'notifications');
const wranglerBin = join(
  dirname(createRequire(join(apiDir, 'package.json')).resolve('wrangler/package.json')),
  'bin',
  'wrangler.js',
);
const pnpmBin = process.env.npm_execpath; // pnpm's own script when started with `pnpm ...`

const step = (text) => console.log(`\n=== ${text}`);
const fail = (text) => {
  console.error(`\n${text}`);
  process.exit(1);
};

/** Runs wrangler with no shell in between (Windows shells split arguments). */
const wrangler = (args, { cwd = apiDir, input, quiet = false, allowFail = false } = {}) => {
  try {
    return execFileSync(process.execPath, [wranglerBin, ...args], {
      cwd,
      input,
      encoding: 'utf8',
      stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', quiet ? 'pipe' : 'inherit'],
      env: { ...process.env, FORCE_COLOR: '0' },
    });
  } catch (error) {
    if (allowFail) return `${error.stdout ?? ''}${error.stderr ?? ''}`;
    process.stdout.write(error.stdout ?? '');
    fail(`wrangler ${args.slice(0, 3).join(' ')} failed. See the message above.`);
  }
};

const pnpm = (args, env = {}) => {
  const [cmd, pre] = pnpmBin ? [process.execPath, [pnpmBin]] : ['pnpm', []];
  execFileSync(cmd, [...pre, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
    shell: !pnpmBin && process.platform === 'win32',
  });
};

// ---------------------------------------------------------------------------------------------

step('Checking the Cloudflare sign-in');
const who = wrangler(['whoami'], { quiet: true, allowFail: true });
if (!/associated with the email|Account ID/i.test(who)) {
  fail('Not signed in to Cloudflare. Run: npx wrangler login   then run this again.');
}

step('Database (D1)');
const findDb = () => {
  const list = JSON.parse(wrangler(['d1', 'list', '--json'], { quiet: true }) || '[]');
  return list.find((db) => db.name === 'booking-db')?.uuid;
};
let databaseId = findDb();
if (!databaseId) {
  wrangler(['d1', 'create', 'booking-db'], { quiet: true });
  databaseId = findDb();
}
if (!databaseId) fail('Could not create the booking-db database.');
console.log(`booking-db: ${databaseId}`);

step('Photo storage (KV)');
const findKv = () => {
  // The list is JSON, but some wrangler versions print a banner line before it.
  const text = wrangler(['kv', 'namespace', 'list'], { quiet: true }) || '[]';
  const list = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1) || '[]');
  return list.find((ns) => ns.title === 'booking-media' || ns.title.endsWith('-booking-media'))?.id;
};
let mediaId = findKv();
if (!mediaId) {
  wrangler(['kv', 'namespace', 'create', 'booking-media'], { quiet: true });
  mediaId = findKv();
}
if (!mediaId) fail('Could not create the booking-media photo storage.');
console.log(`booking-media: ${mediaId}`);

step('Queues');
for (const queue of ['booking-notifications', 'booking-notifications-dlq']) {
  const out = wrangler(['queues', 'create', queue], { quiet: true, allowFail: true });
  console.log(/already (exists|taken)/i.test(out) ? `${queue}: already there` : `${queue}: ready`);
}

// Production copies of the worker configs, next to the originals so their paths still work.
const productionConfig = (dir, vars) => {
  let text = readFileSync(join(dir, 'wrangler.jsonc'), 'utf8')
    .replace(/"database_id":\s*"[^"]*"/, `"database_id": "${databaseId}"`)
    .replace(/("binding":\s*"MEDIA",\s*"id":\s*)"[^"]*"/, `$1"${mediaId}"`);
  for (const [key, value] of Object.entries(vars)) {
    text = text.replace(new RegExp(`"${key}":\\s*"[^"]*"`), `"${key}": ${JSON.stringify(value)}`);
  }
  const file = join(dir, 'wrangler.production.jsonc');
  writeFileSync(file, text);
  return file;
};

// Secrets kept between runs, so running this again never replaces a key in use.
const secretsFile = join(root, '.secrets', 'production.txt');
const saved = existsSync(secretsFile)
  ? Object.fromEntries(
      readFileSync(secretsFile, 'utf8')
        .split(/\r?\n/)
        .filter((line) => /^[A-Z_]+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    )
  : {};
const vapid = async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
  ]);
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey);
  const bytes = (text) => Buffer.from(text, 'base64url');
  return {
    VAPID_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), bytes(jwk.x), bytes(jwk.y)]).toString(
      'base64url',
    ),
    VAPID_PRIVATE_KEY: jwk.d,
  };
};
/** bookings@quickslogix.com for booking.quickslogix.com; the domain itself when it has two parts. */
const senderDomain = (host) =>
  host.split('.').length > 2 ? host.split('.').slice(1).join('.') : host;
const resendKey = (process.env.RESEND_API_KEY ?? saved.RESEND_API_KEY ?? '').trim();
const brevoKey = (process.env.BREVO_API_KEY ?? saved.BREVO_API_KEY ?? '').trim();
const emailOn = Boolean(resendKey || brevoKey);
const emailFrom = (
  args['email-from'] ??
  saved.EMAIL_FROM ??
  (domain ? `Bookings <bookings@${senderDomain(domain)}>` : '')
).trim();
const secrets = {
  JWT_SECRET: saved.JWT_SECRET ?? randomBytes(48).toString('base64'),
  ENCRYPTION_KEY: saved.ENCRYPTION_KEY ?? randomBytes(32).toString('base64'),
  ...(saved.VAPID_PRIVATE_KEY
    ? { VAPID_PUBLIC_KEY: saved.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: saved.VAPID_PRIVATE_KEY }
    : await vapid()),
  ...(resendKey ? { RESEND_API_KEY: resendKey } : {}),
  ...(brevoKey ? { BREVO_API_KEY: brevoKey } : {}),
  ...(emailFrom ? { EMAIL_FROM: emailFrom } : {}),
  ...(resendKey && saved.RESEND_WEBHOOK_SECRET
    ? { RESEND_WEBHOOK_SECRET: saved.RESEND_WEBHOOK_SECRET }
    : {}),
};
const saveSecrets = () => {
  mkdirSync(dirname(secretsFile), { recursive: true });
  writeFileSync(
    secretsFile,
    [
      '# Production keys for the booking platform. Keep a copy in a password manager.',
      '# Never commit or share this file.',
      ...Object.entries(secrets).map(([k, v]) => `${k}=${v}`),
      '',
    ].join('\n'),
  );
};
saveSecrets();

const workersUrl = (text) => /https:\/\/[a-z0-9-]+\.([a-z0-9-]+)\.workers\.dev/i.exec(text);

step("API worker (first pass, to learn this account's workers.dev address)");
const apiConfig = () =>
  productionConfig(apiDir, {
    APP_ENV: 'production',
    VAPID_PUBLIC_KEY: secrets.VAPID_PUBLIC_KEY,
    EMAIL_FROM: emailFrom,
    ...urls.apiVars,
  });
const urls = { apiVars: {} };
let out = wrangler(['deploy', '--config', apiConfig()], { quiet: true });
const match = workersUrl(out);
if (!match) fail(`Could not find the workers.dev address in:\n${out}`);
const sub = match[1];
const at = (name) => `https://${name}.${sub}.workers.dev`;
const site = domain ? `https://${domain}` : null;
const api = site ? `${site}/api` : at('booking-api');
const clientPortal = site ? `${site}/b` : at('booking-client');
const businessPortal = site ?? at('booking-business');
const adminPortal = site ? `${site}/admin` : at('booking-admin');

/** Calls the Resend API with the saved key. Returns null (and says why) when it can't. */
const resend = async (method, path, body) => {
  try {
    const res = await fetch(`https://api.resend.com${path}`, {
      method,
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { error: json.message ?? `HTTP ${res.status}`, status: res.status };
    return json;
  } catch (error) {
    return { error: String(error?.message ?? error), status: 0 };
  }
};
const emailNotes = [];
const sendingDomain = emailFrom.match(/@([^>\s]+)/)?.[1];
if (brevoKey) {
  step('Client emails (Brevo)');
  try {
    const res = await fetch('https://api.brevo.com/v3/senders/domains', {
      headers: { 'api-key': brevoKey, Accept: 'application/json' },
    });
    if (res.status === 401) {
      fail('Brevo did not accept BREVO_API_KEY in .secrets/production.txt. Copy the key again.');
    }
    const json = await res.json().catch(() => ({}));
    const found = json.domains?.find((d) => d.domain_name === sendingDomain);
    if (!found) {
      emailNotes.push(
        `${sendingDomain} is not added in Brevo yet: Senders, Domains & Dedicated IPs > Domains > Add a domain.`,
      );
    } else if (!found.authenticated) {
      emailNotes.push(
        `${sendingDomain} is not authenticated in Brevo yet. Finish it there; emails start once it is.`,
      );
    } else {
      console.log(`${sendingDomain}: authenticated in Brevo`);
    }
  } catch (error) {
    emailNotes.push(`Could not check Brevo: ${error?.message ?? error}`);
  }
} else if (resendKey) {
  step('Client emails (Resend)');
  const domains = await resend('GET', '/domains');
  if (domains.error && domains.status === 401) {
    fail('Resend did not accept RESEND_API_KEY in .secrets/production.txt. Copy the key again.');
  }
  const found = domains.data?.find((d) => d.name === sendingDomain);
  if (domains.error) {
    emailNotes.push(
      'Could not check the domain (the key may be "Sending access" only). Use a Full access key for bounce protection.',
    );
  } else if (!found) {
    emailNotes.push(
      `${sendingDomain} is not added in Resend yet: resend.com/domains, Add domain, then "Auto configure".`,
    );
  } else if (found.status !== 'verified') {
    emailNotes.push(
      `${sendingDomain} is "${found.status}" in Resend. Emails start once it shows Verified (usually minutes).`,
    );
  } else {
    console.log(`${sendingDomain}: verified in Resend`);
  }

  // Bounce and spam-report tracking: one webhook pointing at this API, made once.
  const endpoint = `${api}/v1/webhooks/resend`;
  if (!secrets.RESEND_WEBHOOK_SECRET && !domains.error) {
    const existing = await resend('GET', '/webhooks');
    for (const hook of existing.data ?? []) {
      // Made by an earlier run whose secret was lost: replace it so the new secret is known.
      if (hook.endpoint === endpoint) await resend('DELETE', `/webhooks/${hook.id}`);
    }
    const made = await resend('POST', '/webhooks', {
      endpoint,
      events: ['email.bounced', 'email.complained'],
    });
    if (made.signing_secret) {
      secrets.RESEND_WEBHOOK_SECRET = made.signing_secret;
      saveSecrets();
      console.log('Bounce protection: on');
    } else {
      emailNotes.push(`Bounce protection is off: Resend said "${made.error}".`);
    }
  } else if (secrets.RESEND_WEBHOOK_SECRET) {
    console.log('Bounce protection: on');
  }
}

step('Secrets');
for (const name of [
  'JWT_SECRET',
  'ENCRYPTION_KEY',
  ...(resendKey ? ['RESEND_API_KEY'] : []),
  ...(brevoKey ? ['BREVO_API_KEY'] : []),
  ...(secrets.RESEND_WEBHOOK_SECRET ? ['RESEND_WEBHOOK_SECRET'] : []),
]) {
  wrangler(['secret', 'put', name, '--config', join(apiDir, 'wrangler.production.jsonc')], {
    input: secrets[name],
    quiet: true,
  });
}

step('Database tables (migrations)');
wrangler([
  'd1',
  'migrations',
  'apply',
  'booking-db',
  '--remote',
  '--config',
  join(apiDir, 'wrangler.production.jsonc'),
]);

step('API worker');
urls.apiVars = site
  ? {
      ROOT_DOMAIN: domain,
      CLIENT_PORTAL_URL: clientPortal,
      ALLOWED_ORIGINS: site,
      API_PUBLIC_URL: api,
    }
  : {
      ROOT_DOMAIN: new URL(clientPortal).hostname,
      CLIENT_PORTAL_URL: clientPortal,
      ALLOWED_ORIGINS: [clientPortal, businessPortal, adminPortal].join(','),
      API_PUBLIC_URL: '',
    };
out = wrangler(['deploy', '--config', apiConfig()], { quiet: true });

step('Notifications worker');
const notificationsConfig = productionConfig(notificationsDir, {
  CLIENT_PORTAL_URL: clientPortal,
  BUSINESS_PORTAL_URL: businessPortal,
  API_PUBLIC_URL: api,
  EMAIL_FROM: emailFrom,
  VAPID_PUBLIC_KEY: secrets.VAPID_PUBLIC_KEY,
});
wrangler(['deploy', '--config', notificationsConfig], { cwd: notificationsDir, quiet: true });
for (const name of [
  'ENCRYPTION_KEY',
  'VAPID_PRIVATE_KEY',
  ...(resendKey ? ['RESEND_API_KEY'] : []),
  ...(brevoKey ? ['BREVO_API_KEY'] : []),
]) {
  wrangler(['secret', 'put', name, '--config', notificationsConfig], {
    cwd: notificationsDir,
    input: secrets[name],
    quiet: true,
  });
}

const portalEnv = {
  VITE_API_URL: api,
  VITE_ROOT_DOMAIN: site ? domain : new URL(clientPortal).hostname,
  VITE_BOOKING_URL: clientPortal,
  VITE_CLIENT_PORTAL_URL: clientPortal,
};

if (site) {
  step('Building the three portals for one domain');
  const bases = { 'business-portal': '/', 'admin-portal': '/admin/', 'client-portal': '/b/' };
  const gatewayDir = join(root, 'services', 'gateway');
  const dist = join(gatewayDir, 'dist');
  rmSync(dist, { recursive: true, force: true });
  for (const [app, base] of Object.entries(bases)) {
    pnpm(['--filter', `./apps/${app}`, 'build'], { ...portalEnv, PORTAL_BASE: base });
    cpSync(join(root, 'apps', app, 'dist'), join(dist, base), { recursive: true });
  }

  // The Seralia website, on its own address. Its buttons lead to the portals on --domain.
  if (website) {
    const landing = join(root, 'apps', 'landing');
    const forHosts = (text) =>
      text
        .replaceAll('https://website.quickslogix.com', `https://${website}`)
        .replaceAll('https://booking.quickslogix.com', `https://${domain}`)
        .replaceAll('__DOMAIN__', website)
        .replaceAll('__APP_DOMAIN__', domain)
        .replaceAll('__DATE__', new Date().toISOString().slice(0, 10));
    cpSync(join(landing, 'site'), join(dist, 'site'), { recursive: true });
    const page = join(dist, 'site', 'index.html');
    writeFileSync(page, forHosts(readFileSync(page, 'utf8')));
    // robots.txt, sitemap.xml and llms.txt: the gateway answers them at the website's root.
    mkdirSync(join(dist, 'site', 'root'), { recursive: true });
    for (const file of readdirSync(join(landing, 'root'))) {
      writeFileSync(
        join(dist, 'site', 'root', file),
        forHosts(readFileSync(join(landing, 'root', file), 'utf8')),
      );
    }
  }

  step(
    website
      ? `Putting the portals on ${domain} and the website on ${website}`
      : `Putting it all on ${domain}`,
  );
  const config = join(gatewayDir, 'wrangler.production.jsonc');
  const routes = [domain, ...(website ? [website] : [])]
    .map((host) => `{ "pattern": "${host}", "custom_domain": true }`)
    .join(', ');
  writeFileSync(
    config,
    readFileSync(join(gatewayDir, 'wrangler.jsonc'), 'utf8').replace(
      /\}\s*$/,
      `  "routes": [${routes}],\n  "vars": { "APP_HOST": "${domain}", "WEBSITE_HOST": "${website ?? ''}" },\n}\n`,
    ),
  );
  wrangler(['deploy', '--config', config], { cwd: gatewayDir });
} else {
  step('Building the three portals');
  pnpm(['--filter', './apps/*', 'build'], portalEnv);

  step('Portals');
  for (const app of ['client-portal', 'business-portal', 'admin-portal']) {
    wrangler(['deploy'], { cwd: join(root, 'apps', app), quiet: true });
    console.log(`${app}: deployed`);
  }
}

console.log(`
Live:${website ? `\n  Website             https://${website}` : ''}
  Business Portal     ${businessPortal}/login  (new businesses: ${businessPortal}/signup)
  Client Portal       ${site ? `${clientPortal}/<booking link name>` : `${clientPortal}/?tenant=<booking link name>`}
  Super Admin Portal  ${adminPortal}
  API                 ${api}/health

Keys saved to .secrets/production.txt. Put a copy in your password manager.
Client emails: ${emailOn ? `on via ${brevoKey ? 'Brevo' : 'Resend'}, from ${emailFrom}` : 'off until BREVO_API_KEY (or RESEND_API_KEY) is added (see the top of this script)'}${emailNotes.map((n) => `\n  ${n}`).join('')}${emailOn ? '\n  Test it: Super Admin > Settings > Send a test email.' : ''}
Make your super admin:
  pnpm --filter @platform/api admin:create --email you@company.com --name "Your Name" --remote --config wrangler.production.jsonc
`);
