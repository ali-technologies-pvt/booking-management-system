import { sendBrevo } from './brevo';

/** Result of one delivery attempt. `retryable` failures go back on the queue. */
export type SendResult =
  { ok: true; providerRef: string | null } | { ok: false; retryable: boolean; error: string };

/** Lets tests replace the network. Workers' global fetch is used in production. */
export type Fetcher = typeof fetch;

export type EmailProvider = 'resend' | 'brevo';

export interface EmailSettings {
  /** Which service sends the email. Resend when left out. */
  provider?: EmailProvider;
  apiKey: string;
  /** Platform sender verified in Resend, e.g. "Bookings <bookings@quickslogix.com>". */
  from: string;
  /**
   * Which of these addresses bounced or complained before (lower case). They are skipped,
   * which protects the sending domain's reputation. Left out, nothing is skipped.
   */
  suppressed?: (addresses: string[]) => Promise<Set<string>>;
}

const SUPPRESSED = 'Not sent: this address bounced or reported spam before';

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
  /** Extra headers, e.g. List-Unsubscribe on offers. */
  headers?: Record<string, string>;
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

export const isEmailAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Sends one email through Resend, with an HTML and a plain-text version. */
export const sendEmail = async (
  settings: EmailSettings,
  message: EmailMessage,
  fetcher: Fetcher = fetch,
): Promise<SendResult> => {
  if (!isEmailAddress(message.to)) {
    return { ok: false, retryable: false, error: 'No valid email address' };
  }
  if ((await settings.suppressed?.([message.to]))?.has(message.to.trim().toLowerCase())) {
    return { ok: false, retryable: false, error: SUPPRESSED };
  }
  if (settings.provider === 'brevo') return sendBrevo(settings, message, fetcher);
  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload(settings, message)),
  });
  if (!response.ok) return failed(response);
  const json = (await response.json().catch(() => ({}))) as { id?: string };
  return { ok: true, providerRef: json.id ?? null };
};

export const failed = async (response: Response): Promise<SendResult & { ok: false }> => {
  const body = await response.text().catch(() => '');
  return {
    ok: false,
    retryable: isRetryableStatus(response.status),
    error: `HTTP ${response.status}: ${body.slice(0, 300)}`,
  };
};

/**
 * Sends up to 100 different emails in one request (Resend's batch endpoint, no attachments).
 * Either all are accepted or none are; the result per email is in the same order.
 */
export const sendEmailBatch = async (
  settings: EmailSettings,
  messages: EmailMessage[],
  fetcher: Fetcher = fetch,
): Promise<SendResult[]> => {
  const addressed = messages.filter((m) => isEmailAddress(m.to));
  const blocked = (await settings.suppressed?.(addressed.map((m) => m.to))) ?? new Set<string>();
  const results = new Map<EmailMessage, SendResult>();
  const valid: EmailMessage[] = [];
  for (const m of addressed) {
    if (blocked.has(m.to.trim().toLowerCase())) {
      results.set(m, { ok: false, retryable: false, error: SUPPRESSED });
    } else valid.push(m);
  }
  if (valid.length > 0 && settings.provider === 'brevo') {
    // Brevo has no batch of different emails; campaign batches are small, so one by one.
    for (const m of valid) results.set(m, await sendBrevo(settings, m, fetcher));
  } else if (valid.length > 0) {
    const response = await fetcher('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(valid.map((m) => payload(settings, { ...m, attachments: [] }))),
    });
    if (!response.ok) {
      const failure = await failed(response);
      for (const m of valid) results.set(m, failure);
    } else {
      const json = (await response.json().catch(() => ({}))) as { data?: { id?: string }[] };
      valid.forEach((m, i) =>
        results.set(m, { ok: true, providerRef: json.data?.[i]?.id ?? null }),
      );
    }
  }
  return messages.map(
    (m) => results.get(m) ?? { ok: false, retryable: false, error: 'No valid email address' },
  );
};

const payload = (settings: EmailSettings, message: EmailMessage) => ({
  from: senderWithName(settings.from, message.fromName),
  to: [message.to],
  subject: message.subject,
  html: message.html,
  text: message.text,
  ...(message.replyTo && isEmailAddress(message.replyTo) ? { reply_to: [message.replyTo] } : {}),
  ...(message.attachments?.length
    ? {
        attachments: message.attachments.map((file) => ({
          filename: file.filename,
          content: toBase64(file.content),
          content_type: file.contentType,
        })),
      }
    : {}),
  ...(message.headers ? { headers: message.headers } : {}),
});

/**
 * Email settings from a worker's environment: Brevo when BREVO_API_KEY is set, otherwise
 * Resend when RESEND_API_KEY is set. Null (email off) without a key or a sender.
 */
export const emailSettingsFromEnv = (env: {
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}): EmailSettings | null => {
  if (!env.EMAIL_FROM) return null;
  if (env.BREVO_API_KEY)
    return { provider: 'brevo', apiKey: env.BREVO_API_KEY, from: env.EMAIL_FROM };
  if (env.RESEND_API_KEY)
    return { provider: 'resend', apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM };
  return null;
};
