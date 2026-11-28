import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { IntegrationStatus } from '@platform/contracts';
import { call, signUp } from './helpers';

const twilio = {
  provider: 'twilio',
  accountSid: `AC${'a'.repeat(32)}`,
  authToken: 'super-secret-auth-token-123',
  from: '+15005550006',
};

describe('messaging integrations', () => {
  it('saves the SMS sender encrypted and never returns the token', async () => {
    const { token } = await signUp();
    const saved = await call<IntegrationStatus>('/v1/settings/integrations/sms', {
      token,
      method: 'PUT',
      body: twilio,
    });
    expect(saved.status).toBe(200);
    expect(saved.data.summary).toBe('Twilio, sender +15005550006');

    const list = await call<IntegrationStatus[]>('/v1/settings/integrations', { token });
    expect(JSON.stringify(list.data)).not.toContain(twilio.authToken);
    expect(list.data.find((i) => i.kind === 'sms')?.connected).toBe(true);
    expect(list.data.find((i) => i.kind === 'whatsapp')?.connected).toBe(false);

    const row = await env.DB.prepare('SELECT config_encrypted FROM tenant_integrations').first<{
      config_encrypted: string;
    }>();
    expect(row?.config_encrypted).not.toContain(twilio.authToken);
  });

  it('validates WhatsApp credentials', async () => {
    const { token } = await signUp();
    const result = await call('/v1/settings/integrations/whatsapp', {
      token,
      method: 'PUT',
      body: { phoneNumberId: '1' },
    });
    expect(result.status).toBe(400);
  });

  it('is owner-only', async () => {
    expect((await call('/v1/settings/integrations')).status).toBe(401);
  });
});
