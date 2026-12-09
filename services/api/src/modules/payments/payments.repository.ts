import { and, eq } from 'drizzle-orm';
import {
  paymentProviderFor,
  type Currency,
  type PayfastConfig,
  type PaymentStatus,
  type StripeConfig,
} from '@platform/contracts';
import { auditLogs, payments, tenantIntegrations, type Database } from '@platform/db';
import { decryptJson } from '@platform/secrets';
import { newId } from '../../lib/ids';

/** The business's saved Stripe keys, or null when online payments are not connected. */
export const loadStripeConfig = async (
  db: Database,
  encryptionKey: string,
  tenantId: string,
): Promise<StripeConfig | null> => {
  const row = await db
    .select()
    .from(tenantIntegrations)
    .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, 'stripe')))
    .get();
  return row ? decryptJson<StripeConfig>(row.configEncrypted, encryptionKey) : null;
};

/** True when clients can pay this business online (Stripe for USD/GBP, PayFast for PKR). */
export const takesOnlinePayments = (db: Database, tenantId: string, currency: Currency) =>
  hasOnlinePayments(db, tenantId, paymentProviderFor(currency));

/** The business's saved PayFast merchant details, or null when PayFast is not connected. */
export const loadPayfastConfig = async (
  db: Database,
  encryptionKey: string,
  tenantId: string,
): Promise<PayfastConfig | null> => {
  const row = await db
    .select()
    .from(tenantIntegrations)
    .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, 'payfast')))
    .get();
  return row ? decryptJson<PayfastConfig>(row.configEncrypted, encryptionKey) : null;
};

/** True when the business takes online payments through the gateway for its currency. */
export const hasOnlinePayments = async (
  db: Database,
  tenantId: string,
  provider: 'stripe' | 'payfast',
): Promise<boolean> =>
  Boolean(
    await db
      .select({ id: tenantIntegrations.id })
      .from(tenantIntegrations)
      .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, provider)))
      .get(),
  );

export const recordPayment = (
  db: Database,
  input: {
    id?: string;
    tenantId: string;
    appointmentId: string;
    provider?: 'stripe' | 'payfast';
    providerRef: string;
    amountMinor: number;
    currency: Currency;
  },
) =>
  db
    .insert(payments)
    .values({ provider: 'stripe', status: 'pending', ...input, id: input.id ?? newId() });

export const paymentsForAppointment = (db: Database, tenantId: string, appointmentId: string) =>
  db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, tenantId), eq(payments.appointmentId, appointmentId)))
    .all();

export const findPaymentByRef = (
  db: Database,
  tenantId: string,
  providerRef: string,
  provider: 'stripe' | 'payfast' = 'stripe',
) =>
  db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.tenantId, tenantId),
        eq(payments.provider, provider),
        eq(payments.providerRef, providerRef),
      ),
    )
    .get();

export const setPaymentStatus = (
  db: Database,
  tenantId: string,
  paymentId: string,
  status: PaymentStatus,
) =>
  db
    .update(payments)
    .set({ status, updatedAt: Date.now() })
    .where(and(eq(payments.tenantId, tenantId), eq(payments.id, paymentId)));

export const audit = (
  db: Database,
  entry: { tenantId: string; action: string; entityId: string; note: string },
) => db.insert(auditLogs).values({ id: newId(), entity: 'payment', actorUserId: null, ...entry });
