/** Result of one delivery attempt. `retryable` failures go back on the queue. */
export type SendResult =
  { ok: true; providerRef: string | null } | { ok: false; retryable: boolean; error: string };

/** Lets tests replace the network. Workers' global fetch is used in production. */
export type Fetcher = typeof fetch;

export interface EmailSettings {
  apiKey: string;
  /** Platform sender verified in Resend, e.g. "Bookings <bookings@quickslogix.com>". */
  from: string;
}

export interface EmailAttachment {
  filename: string;
  /** File contents as plain text; sent base64 encoded. */
  content: string;
  contentType: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Shown as the sender's name, e.g. the business, instead of the platform's. */
  fromName?: string | null;
  /** Where the client's reply goes, usually the business's own inbox. */
  replyTo?: string | null;
  attachments?: EmailAttachment[];
}

/** The bare address from "Name <address>" or "address". */
export const senderAddress = (from: string): string => {
  const match = /<([^>]+)>/.exec(from);
  return (match?.[1] ?? from).trim();
};

/** "Glow Clinic" <bookings@...>: the business name, with quotes and line breaks taken out. */
export const senderWithName = (from: string, name: string | null | undefined): string => {
  const clean = (name ?? '').replace(/["\\\r\n<>]/g, '').trim();
  return clean ? `"${clean}" <${senderAddress(from)}>` : from;
};

const toBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

/** 5xx and 429 are temporary; 4xx means the request itself is wrong and retrying won't help. */
const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;

const isEmailAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Sends one email through Resend, with an HTML and a plain-text version. */
export const sendEmail = async (
  settings: EmailSettings,
  message: EmailMessage,
  fetcher: Fetcher = fetch,
): Promise<SendResult> => {
  if (!isEmailAddress(message.to)) {
    return { ok: false, retryable: false, error: 'No valid email address' };
  }
  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: senderWithName(settings.from, message.fromName),
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(message.replyTo && isEmailAddress(message.replyTo)
        ? { reply_to: [message.replyTo] }
        : {}),
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((file) => ({
              filename: file.filename,
              content: toBase64(file.content),
              content_type: file.contentType,
            })),
          }
        : {}),
    }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    return {
      ok: false,
      retryable: isRetryableStatus(response.status),
      error: `HTTP ${response.status}: ${body.slice(0, 300)}`,
    };
  }
  const json = (await response.json().catch(() => ({}))) as { id?: string };
  return { ok: true, providerRef: json.id ?? null };
};
