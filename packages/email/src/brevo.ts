import {
  failed,
  isEmailAddress,
  senderAddress,
  type EmailMessage,
  type EmailSettings,
  type Fetcher,
  type SendResult,
} from './resend';

/** The display name in "Name <address>", if any. */
const senderName = (from: string): string | null => {
  const match = /^\s*"?([^"<]*?)"?\s*</.exec(from);
  return match?.[1]?.trim() || null;
};

const cleanName = (name: string | null | undefined) =>
  (name ?? '').replace(/["\\\r\n<>]/g, '').trim();

const toBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

/** Sends one email through Brevo's transactional API (free plan: 300 emails a day). */
export const sendBrevo = async (
  settings: EmailSettings,
  message: EmailMessage,
  fetcher: Fetcher,
): Promise<SendResult> => {
  const name = cleanName(message.fromName) || senderName(settings.from);
  const body = {
    sender: { email: senderAddress(settings.from), ...(name ? { name } : {}) },
    to: [{ email: message.to }],
    subject: message.subject,
    htmlContent: message.html,
    textContent: message.text,
    ...(message.replyTo && isEmailAddress(message.replyTo)
      ? { replyTo: { email: message.replyTo } }
      : {}),
    ...(message.headers ? { headers: message.headers } : {}),
    ...(message.attachments?.length
      ? {
          attachment: message.attachments.map((file) => ({
            name: file.filename,
            content: toBase64(file.content),
          })),
        }
      : {}),
  };
  const response = await fetcher('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': settings.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) return failed(response);
  const json = (await response.json().catch(() => ({}))) as { messageId?: string };
  return { ok: true, providerRef: json.messageId ?? null };
};
