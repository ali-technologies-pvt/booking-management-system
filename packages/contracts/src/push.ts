import { z } from 'zod';

/** What a browser gives us when someone turns on notifications on a device. */
export const pushSubscriptionInputSchema = z.object({
  endpoint: z.url().max(1000).startsWith('https://'),
  keys: z.object({
    p256dh: z.string().min(80).max(100),
    auth: z.string().min(16).max(40),
  }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const pushUnsubscribeInputSchema = z.object({ endpoint: z.url().max(1000) });

/** Public key the browser needs to subscribe. Null when push is not set up on this platform. */
export const pushConfigSchema = z.object({ publicKey: z.string().nullable() });
export type PushConfig = z.infer<typeof pushConfigSchema>;
