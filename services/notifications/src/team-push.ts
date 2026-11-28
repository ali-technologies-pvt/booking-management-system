import { and, eq, inArray, or } from 'drizzle-orm';
import { memberships, pushSubscriptions, type Database } from '@platform/db';
import { sendPush, type PushPayload, type VapidKeys } from './channels/webpush';
import type { Fetcher } from './channels/types';

export type TeamPushResult = { delivered: number; failed: number; retry: boolean };

/**
 * Tells the team about a new or cancelled online booking on their own devices: the front desk
 * (owner, manager, receptionist) and the person the client booked with.
 * Devices that have unsubscribed for good are removed as we find them.
 */
export const pushToTeam = async (
  db: Database,
  vapid: VapidKeys,
  input: { tenantId: string; staffUserId: string | null; payload: PushPayload; fetcher?: Fetcher },
): Promise<TeamPushResult> => {
  const frontDesk = db
    .select({ id: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, input.tenantId),
        inArray(memberships.role, ['owner', 'manager', 'receptionist']),
      ),
    );
  const devices = await db
    .select()
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.tenantId, input.tenantId),
        input.staffUserId
          ? or(
              inArray(pushSubscriptions.userId, frontDesk),
              eq(pushSubscriptions.userId, input.staffUserId),
            )
          : inArray(pushSubscriptions.userId, frontDesk),
      ),
    )
    .all();

  const result: TeamPushResult = { delivered: 0, failed: 0, retry: false };
  for (const device of devices) {
    const sent = await sendPush(
      { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth },
      input.payload,
      vapid,
      input.fetcher,
    );
    if (sent.ok) result.delivered += 1;
    else if ('gone' in sent) {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, device.id));
    } else {
      result.failed += 1;
      if (sent.retryable) result.retry = true;
    }
  }
  return result;
};
