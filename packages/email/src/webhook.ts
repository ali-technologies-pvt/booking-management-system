/**
 * Resend signs webhooks the Svix way: HMAC-SHA256 over "id.timestamp.body" with the
 * base64 key after "whsec_", sent as one or more "v1,<base64>" values in svix-signature.
 */

/** Signatures older or newer than this are refused, so a captured request can't be replayed. */
const TOLERANCE_SECONDS = 5 * 60;

export interface WebhookHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

const fromBase64 = (value: string) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const toBase64 = (bytes: ArrayBuffer): string => {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
};

/** Constant-time comparison, so the check doesn't leak how much of a signature matched. */
const sameText = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export const signResendWebhook = async (
  secret: string,
  id: string,
  timestamp: string,
  body: string,
): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw',
    fromBase64(secret.replace(/^whsec_/, '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`),
  );
  return `v1,${toBase64(mac)}`;
};

/** True when the raw body was signed with this secret within the last few minutes. */
export const verifyResendWebhook = async (
  secret: string,
  headers: WebhookHeaders,
  body: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<boolean> => {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;
  const sentAt = Number(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(nowSeconds - sentAt) > TOLERANCE_SECONDS) return false;
  let expected: string;
  try {
    expected = await signResendWebhook(secret, id, timestamp, body);
  } catch {
    return false; // a secret that isn't valid base64
  }
  return signature.split(' ').some((candidate) => sameText(candidate, expected));
};

/** The part of a Resend email event this platform reads. */
export interface ResendEmailEvent {
  type: string;
  data?: {
    email_id?: string;
    to?: string[];
    bounce?: { type?: string; subType?: string; message?: string };
  };
}
