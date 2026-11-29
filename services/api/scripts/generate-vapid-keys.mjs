#!/usr/bin/env node
/**
 * Makes the key pair that lets this platform send notifications to team phones and computers.
 *
 *   pnpm --filter @platform/api vapid:generate
 *
 * Put the public key in VAPID_PUBLIC_KEY (API and notifications workers, wrangler.jsonc) and the
 * private key in the notifications worker's secret VAPID_PRIVATE_KEY. Make them once and keep
 * them: a new pair stops notifications to every device that already subscribed.
 */
import { webcrypto as crypto } from 'node:crypto';

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
]);
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
const bytes = (text) => Buffer.from(text, 'base64url');
const publicKey = Buffer.concat([Buffer.from([4]), bytes(jwk.x), bytes(jwk.y)]).toString(
  'base64url',
);

console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
console.log('\nThe private key is a secret: wrangler secret put VAPID_PRIVATE_KEY');
