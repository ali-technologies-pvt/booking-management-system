import type { WhatsappConfig } from '@platform/contracts';
import { failure, type Fetcher, type SendResult } from './types';

const GRAPH_API = 'https://graph.facebook.com/v21.0';

/**
 * Sends an approved template message through the business's own WhatsApp Cloud API number.
 * Business-initiated WhatsApp messages must use templates; free text is only allowed
 * inside a 24-hour window after the client writes first.
 */
export const sendWhatsappTemplate = async (
  config: WhatsappConfig,
  to: string,
  template: string,
  parameters: string[],
  fetcher: Fetcher = fetch,
): Promise<SendResult> => {
  const response = await fetcher(`${GRAPH_API}/${config.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: to.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: template,
        language: { code: config.templateLanguage },
        components: [
          { type: 'body', parameters: parameters.map((text) => ({ type: 'text', text })) },
        ],
      },
    }),
  });
  if (!response.ok) return failure(response);
  const body = (await response.json()) as { messages?: { id?: string }[] };
  return { ok: true, providerRef: body.messages?.[0]?.id ?? null };
};
