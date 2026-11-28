import { and, eq } from 'drizzle-orm';
import type { Currency, PaymentStatus, StripeConfig } from '@platform/contracts';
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

export const hasStripe = async (db: Database, tenantId: string): Promise<boolean> =>
  Boolean(
    await db
      .select({ id: tenantIntegrations.id })
      .from(tenantIntegrations)
      .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, 'stripe')))
      .get(),
  );

export const recordPayment = (
  db: Database,
  input: {
    tenantId: string;
    appointmentId: string;
    providerRef: string;
    amountMinor: number;
    currency: Currency;
  },
) => db.insert(payments).values({ id: newId(), provider: 'stripe', status: 'pending', ...input });

export const paymentsForAppointment = (db: Database, tenantId: string, appointmentId: string) =>
  db
    .select()
    .from(payments)
    .where(and(eq(payments.tenantId, tenantId), eq(payments.appointmentId, appointmentId)))
    .all();

export const findPaymentByRef = (db: Database, tenantId: string, providerRef: string) =>
  db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.tenantId, tenantId),
        eq(payments.provider, 'stripe'),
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
