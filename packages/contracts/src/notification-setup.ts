import { z } from 'zod';
import { instantSchema, phoneSchema } from './common';
import { integrationStatusSchema } from './integrations';

/** "We set it up for you": where a business's WhatsApp and SMS setup stands. */
export const notificationSetupStatusSchema = z.enum(['requested', 'in_progress', 'live']);
export type NotificationSetupStatus = z.infer<typeof notificationSetupStatusSchema>;

export const notificationLanguageSchema = z.enum(['en', 'ur', 'roman_ur']);

/** What the business tells us so the platform team can set up their messaging. */
export const notificationSetupRequestSchema = z.object({
  contactName: z.string().trim().min(2).max(80),
  contactPhone: phoneSchema,
  /** The number clients will get WhatsApp messages from. */
  whatsappNumber: phoneSchema.nullable().default(null),
  /** Whether that number is already on the WhatsApp Business app (it must be moved). */
  numberOnWhatsappApp: z.boolean().default(false),
  /** Has a Meta (Facebook) Business account already. */
  hasMetaBusiness: z.boolean().default(false),
  /** Name clients see on messages, e.g. "Lumière Skin Clinic". */
  displayName: z.string().trim().min(2).max(60),
  languages: z.array(notificationLanguageSchema).min(1).default(['en']),
  wantsSms: z.boolean().default(false),
  /** Preferred SMS sender name (UK, Pakistan) or number, if they have one. */
  smsSender: z.string().trim().max(20).nullable().default(null),
  notes: z.string().trim().max(1000).nullable().default(null),
});
export type NotificationSetupRequest = z.infer<typeof notificationSetupRequestSchema>;
export type NotificationSetupRequestInput = z.input<typeof notificationSetupRequestSchema>;

export const notificationSetupSchema = z.object({
  status: notificationSetupStatusSchema,
  details: notificationSetupRequestSchema,
  adminNote: z.string().nullable(),
  requestedAt: instantSchema,
  updatedAt: instantSchema,
});
export type NotificationSetup = z.infer<typeof notificationSetupSchema>;

/** Everything the messaging screen needs in one answer. */
export const notificationOverviewSchema = z.object({
  setup: notificationSetupSchema.nullable(),
  whatsapp: integrationStatusSchema,
  sms: integrationStatusSchema,
  /** Email is always on: sent from the platform with the business's name. */
  emailOn: z.boolean(),
});
export type NotificationOverview = z.infer<typeof notificationOverviewSchema>;

export const updateNotificationSetupInputSchema = z.object({
  status: notificationSetupStatusSchema,
  adminNote: z.string().trim().max(300).nullable().default(null),
});
export type UpdateNotificationSetupInput = z.infer<typeof updateNotificationSetupInputSchema>;

export const notificationTestInputSchema = z.object({
  channel: z.enum(['whatsapp', 'sms']),
  to: phoneSchema,
});
export type NotificationTestInput = z.infer<typeof notificationTestInputSchema>;

export const notificationTestResultSchema = z.object({
  ok: z.boolean(),
  /** Plain words: what happened, and what to fix if it failed. */
  message: z.string(),
});
export type NotificationTestResult = z.infer<typeof notificationTestResultSchema>;
