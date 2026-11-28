import { failure, type Fetcher, type SendResult } from './types';

export interface EmailSettings {
  apiKey: string;
  /** Platform sender, e.g. "Bookings <bookings@example.com>". */
  from: string;
}

/** Sends a plain-text email through Resend. The business name appears as the reply-to name. */
export const sendEmail = async (
  settings: EmailSettings,
  message: { to: string; subject: string; text: string; replyToName: string },
  fetcher: Fetcher = fetch,
): Promise<SendResult> => {
  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: settings.from,
      to: [message.to],
      subject: message.subject,
      text: `${message.text}\n\n— ${message.replyToName}`,
    }),
  });
  if (!response.ok) return failure(response);
  const json = (await response.json()) as { id?: string };
  return { ok: true, providerRef: json.id ?? null };
};
