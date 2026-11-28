/**
 * Encrypts small secrets with AES-256-GCM using Web Crypto (available in Workers and
 * browsers). The key comes from the ENCRYPTION_KEY secret: 32 random bytes, base64.
 * Generate one with: openssl rand -base64 32
 *
 * Output format: v1.<iv base64>.<ciphertext base64>. The version prefix lets us rotate
 * keys later without breaking stored values.
 */
const VERSION = 'v1';

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const importKey = async (base64Key: string): Promise<CryptoKey> => {
  const raw = fromBase64(base64Key);
  if (raw.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes (base64)');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
};

export const encryptSecret = async (plaintext: string, base64Key: string): Promise<string> => {
  const key = await importKey(base64Key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return `${VERSION}.${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
};

export const decryptSecret = async (payload: string, base64Key: string): Promise<string> => {
  const [version, iv, data] = payload.split('.');
  if (version !== VERSION || !iv || !data) throw new Error('Unrecognised encrypted value');
  const key = await importKey(base64Key);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) },
    key,
    fromBase64(data),
  );
  return new TextDecoder().decode(plain);
};

export const encryptJson = (value: unknown, base64Key: string) =>
  encryptSecret(JSON.stringify(value), base64Key);

export const decryptJson = async <T>(payload: string, base64Key: string): Promise<T> =>
  JSON.parse(await decryptSecret(payload, base64Key)) as T;

/** Shows only the last 4 characters, for settings screens: "••••••3f9a". */
export const maskSecret = (value: string): string =>
  value.length <= 4 ? '••••' : `••••••${value.slice(-4)}`;
