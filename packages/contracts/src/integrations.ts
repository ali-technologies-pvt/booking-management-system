import { z } from 'zod';
import { phoneSchema } from './common';

/**
 * Each business connects its OWN WhatsApp Business number and SMS sender, so messages
 * come from the clinic's number and the provider bills the clinic directly.
 */

/** Meta WhatsApp Cloud API. Templates must be approved in Meta Business Manager first. */
export const whatsappConfigSchema = z.object({
  /**
   * Meta's id for the number (15 or so digits), NOT the phone number itself. People often
   * paste their WhatsApp number here, so anything that looks like one is refused.
   */
  phoneNumberId: z
    .string()
    .trim()
    .refine((v) => !/^[+0]/.test(v) && !/[\s-]/.test(v), {
      message:
        'This looks like a phone number. Phone Number ID is a long number from WhatsApp Manager, under Phone numbers.',
    })
    .refine((v) => /^\d{13,20}$/.test(v), {
      message: 'Phone Number ID is 13 to 20 digits, copied from WhatsApp Manager.',
    }),
  businessAccountId: z
    .string()
    .trim()
    .regex(/^\d{10,20}$/, 'WhatsApp Business Account ID is a long number from WhatsApp Manager.'),
  accessToken: z
    .string()
    .trim()
    .min(20)
    .max(1000)
    .regex(/^EAA/, 'Access token starts with EAA. Use a permanent System User token from Meta.'),
  /** Language code of the approved templates, e.g. en, en_GB, ur. */
  templateLanguage: z.string().trim().min(2).max(10).default('en'),
  /**
   * Names of the approved templates. Each takes five body parameters in this order:
   * client name, service, staff member, date and time, business name.
   */
  templates: z
    .object({
      confirmation: z.string().trim().min(1).default('appointment_confirmation'),
      reminder: z.string().trim().min(1).default('appointment_reminder'),
      cancellation: z.string().trim().min(1).default('appointment_cancelled'),
    })
    .default({
      confirmation: 'appointment_confirmation',
      reminder: 'appointment_reminder',
      cancellation: 'appointment_cancelled',
    }),
});
export type WhatsappConfig = z.infer<typeof whatsappConfigSchema>;

/** Twilio works in the USA, UK and Pakistan. More SMS gateways plug in behind the same shape. */
export const smsConfigSchema = z.object({
  provider: z.literal('twilio'),
  accountSid: z
    .string()
    .trim()
    .regex(/^AC[0-9a-fA-F]{32}$/, 'Twilio Account SID starts with AC'),
  authToken: z.string().trim().min(20).max(200),
  /** The sender: a phone number in E.164 or an approved alphanumeric sender id. */
  from: z.union([phoneSchema, z.string().regex(/^[A-Za-z0-9 ]{3,11}$/)]),
});
export type SmsConfig = z.infer<typeof smsConfigSchema>;

export const integrationKindSchema = z.enum(['whatsapp', 'sms', 'stripe', 'payfast']);
export type IntegrationKind = z.infer<typeof integrationKindSchema>;

/** What the settings screen shows: never the secret itself. */
export const integrationStatusSchema = z.object({
  kind: integrationKindSchema,
  connected: z.boolean(),
  status: z.enum(['pending', 'active', 'failed']).nullable(),
  /** Safe summary such as the sender number or a masked token. */
  summary: z.string().nullable(),
});
export type IntegrationStatus = z.infer<typeof integrationStatusSchema>;

/** Jobs on the notifications queue. The API and scheduler produce them; the notifications worker consumes them. */
export const notificationJobSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('appointment.confirmed'),
    tenantId: z.string(),
    appointmentId: z.string(),
  }),
  z.object({
    type: z.literal('appointment.cancelled'),
    tenantId: z.string(),
    appointmentId: z.string(),
  }),
  /** The booking moved to a new time. `startsAt` is the new time, so each move is told once. */
  z.object({
    type: z.literal('appointment.rescheduled'),
    tenantId: z.string(),
    appointmentId: z.string(),
    startsAt: z.string(),
  }),
  z.object({
    type: z.literal('appointment.reminder'),
    tenantId: z.string(),
    appointmentId: z.string(),
    reminder: z.enum(['24h', '2h']),
  }),
  /** Sends the next batch of a campaign, from `cursor` (the last client id done) onward. */
  z.object({
    type: z.literal('campaign.send'),
    tenantId: z.string(),
    campaignId: z.string(),
    cursor: z.string().nullable(),
  }),
  /** Account emails for a client of a business: confirm the address, or reset the password. */
  z.object({
    type: z.literal('account.email'),
    tenantId: z.string(),
    purpose: z.enum(['verify', 'reset']),
    to: z.string(),
    name: z.string(),
    link: z.string(),
  }),
]);
export type NotificationJob = z.infer<typeof notificationJobSchema>;
