import { failure, type Fetcher, type SendResult } from './types';

/**
 * Web Push from a Worker: VAPID signing (RFC 8292) and message encryption (RFC 8291, aes128gcm)
 * with WebCrypto only. The browser's push service (Google, Mozilla, Apple) delivers the message
 * to the installed Business Portal, even when it is closed.
 */

export interface PushSubscriptionKeys {
  endpoint: string;
  /** The device's public key and auth secret, base64url, as the browser gave them. */
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  /** 65-byte uncompressed public key, base64url. Shared with browsers. */
  publicKey: string;
  /** 32-byte private scalar, base64url. A secret. */
  privateKey: string;
  /** Contact for push services, for example mailto:support@example.com. */
  subject: string;
}

export interface PushPayload {
  title: string;
  body: string;
  /** Where tapping the notification goes inside the portal. */
  url: string;
}

const encoder = new TextEncoder();

export const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const padded = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

/** The signed token that proves to the push service which server is sending. */
const vapidToken = async (endpoint: string, vapid: VapidKeys, nowMs: number): Promise<string> => {
  const publicBytes = fromBase64Url(vapid.publicKey);
  const key = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: toBase64Url(publicBytes.slice(1, 33)),
      y: toBase64Url(publicBytes.slice(33, 65)),
      d: vapid.privateKey,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(
    encoder.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(nowMs / 1000) + 12 * 60 * 60,
        sub: vapid.subject,
      }),
    ),
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    encoder.encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${toBase64Url(new Uint8Array(signature))}`;
};

const hkdf = async (
  secret: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  bytes: number,
): Promise<Uint8Array<ArrayBuffer>> => {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    bytes * 8,
  );
  return new Uint8Array(bits);
};

/** Encrypts one message for one device (RFC 8291). Exported so tests can check it round-trips. */
export const encryptPayload = async (
  subscription: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>,
  plaintext: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> => {
  const devicePublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const ephemeral = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const serverPublic = new Uint8Array(
    (await crypto.subtle.exportKey('raw', ephemeral.publicKey)) as ArrayBuffer,
  );
  const deviceKey = await crypto.subtle.importKey(
    'raw',
    devicePublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: deviceKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      ephemeral.privateKey,
      256,
    ),
  );

  const ikm = await hkdf(
    shared,
    authSecret,
    concat(encoder.encode('WebPush: info\0'), devicePublic, serverPublic),
    32,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await hkdf(ikm, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, encoder.encode('Content-Encoding: nonce\0'), 12);

  // One record: the message, then 0x02 to mark it as the last one.
  const record = concat(plaintext, new Uint8Array([2]));
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, record),
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);
  return concat(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, encrypted);
};

export type PushResult = SendResult | { ok: false; retryable: false; error: string; gone: true };

/**
 * Sends one notification. A 404 or 410 means the device unsubscribed for good: the caller
 * should delete that subscription (`gone: true`).
 */
export const sendPush = async (
  subscription: PushSubscriptionKeys,
  payload: PushPayload,
  vapid: VapidKeys,
  fetcher: Fetcher = fetch,
  nowMs: number = Date.now(),
): Promise<PushResult> => {
  const body = await encryptPayload(subscription, encoder.encode(JSON.stringify(payload)));
  const token = await vapidToken(subscription.endpoint, vapid, nowMs);
  let response: Response;
  try {
    response = await fetcher(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${token}, k=${vapid.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '3600',
        Urgency: 'high',
      },
      body,
    });
  } catch (error) {
    return { ok: false, retryable: true, error: `network: ${String(error)}` };
  }
  if (response.ok) return { ok: true, providerRef: null };
  if (response.status === 404 || response.status === 410) {
    return { ok: false, retryable: false, error: `HTTP ${response.status}`, gone: true };
  }
  return failure(response);
};
