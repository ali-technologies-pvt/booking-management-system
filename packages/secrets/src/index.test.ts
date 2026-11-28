import { describe, expect, it } from 'vitest';
import {
  decryptJson,
  decryptSecret,
  encryptJson,
  encryptSecret,
  maskSecret,
  signBookingLink,
  verifyBookingLink,
} from './index';

const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const otherKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));

describe('secrets', () => {
  it('round-trips a value', async () => {
    const sealed = await encryptSecret('whatsapp-token-123', key);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain('whatsapp-token-123');
    expect(await decryptSecret(sealed, key)).toBe('whatsapp-token-123');
  });

  it('uses a fresh IV every time', async () => {
    expect(await encryptSecret('same', key)).not.toBe(await encryptSecret('same', key));
  });

  it('refuses the wrong key and tampered data', async () => {
    const sealed = await encryptSecret('secret', key);
    await expect(decryptSecret(sealed, otherKey)).rejects.toThrow();
    const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'B=' : 'A=');
    await expect(decryptSecret(tampered, key)).rejects.toThrow();
  });

  it('round-trips JSON', async () => {
    const config = { accountSid: 'AC1', authToken: 'tok' };
    expect(await decryptJson(await encryptJson(config, key), key)).toEqual(config);
  });

  it('rejects keys of the wrong length', async () => {
    await expect(encryptSecret('x', btoa('short'))).rejects.toThrow('32 bytes');
  });

  it('masks secrets', () => {
    expect(maskSecret('abcdef123456')).toBe('••••••3456');
    expect(maskSecret('abc')).toBe('••••');
  });

  it('signs booking links that only open their own booking', async () => {
    const link = await signBookingLink('01APPOINTMENT', key);
    expect(link).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await verifyBookingLink('01APPOINTMENT', link, key)).toBe(true);
    expect(await verifyBookingLink('01OTHER', link, key)).toBe(false);
    const tampered = (link.startsWith('A') ? 'B' : 'A') + link.slice(1);
    expect(await verifyBookingLink('01APPOINTMENT', tampered, key)).toBe(false);
    expect(await verifyBookingLink('01APPOINTMENT', 'short', key)).toBe(false);
    expect(await verifyBookingLink('01APPOINTMENT', link, otherKey)).toBe(false);
  });
});
