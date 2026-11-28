import type { SmsConfig } from '@platform/contracts';
import { failure, type Fetcher, type SendResult } from './types';

/** Sends an SMS from the business's own Twilio account and sender. */
export const sendSms = async (
  config: SmsConfig,
  to: string,
  body: string,
  fetcher: Fetcher = fetch,
): Promise<SendResult> => {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`;
  const response = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${config.accountSid}:${config.authToken}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: config.from, Body: body }),
  });
  if (!response.ok) return failure(response);
  const json = (await response.json()) as { sid?: string };
  return { ok: true, providerRef: json.sid ?? null };
};
