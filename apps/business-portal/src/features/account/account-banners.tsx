import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { LifeBuoy, Megaphone, TriangleAlert } from 'lucide-react';
import { can } from '@platform/contracts';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

const DAY = 86_400_000;

/** Lines across the top of every page: support sign-in, platform news, and plan reminders. */
export const AccountBanners = () => {
  const { api, session, signOut } = useSignedIn();
  const business = useBusiness();
  const [now] = useState(() => Date.now());
  const plan = useQuery({
    queryKey: ['account', 'plan'],
    queryFn: () => api.myPlan(),
    staleTime: 5 * 60_000,
  });
  const canManageTeam = can(session.user.role, 'manageStaff');
  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: () => api.staff(),
    enabled: canManageTeam,
  });
  if (!plan.data) return null;
  // Someone with no hours can never be booked; clients would only see closed days.
  const noHours = (staff.data ?? []).filter((m) => m.active && m.workingHours.length === 0);
  const { impersonated, announcement, subscription } = plan.data;
  const owner = can(session.user.role, 'manageSettings');
  const trialEnds =
    subscription?.status === 'trialing' && subscription.trialEndsAt
      ? new Date(subscription.trialEndsAt)
      : null;
  const unpaid = subscription?.status === 'past_due' || subscription?.status === 'cancelled';

  return (
    <div className="mb-6 flex flex-col gap-2">
      {impersonated ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-ink ring-1 ring-brand-accent">
          <LifeBuoy className="size-4 shrink-0 text-brand-ink" />
          <p className="min-w-0 flex-1">
            <strong>Support session.</strong> You are signed in to {business.name} as the owner.
            Changes here are real and are recorded.
          </p>
          <button
            type="button"
            onClick={() => {
              signOut();
              window.close();
            }}
            className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-on-brand hover:bg-brand-strong"
          >
            End session
          </button>
        </div>
      ) : null}
      {announcement ? (
        <div className="flex items-center gap-3 rounded-2xl bg-brand px-4 py-3 text-sm text-white">
          <Megaphone className="size-4 shrink-0" />
          <p>{announcement}</p>
        </div>
      ) : null}
      {canManageTeam && noHours.length ? (
        <Link
          to="/team"
          className="flex items-center gap-3 rounded-2xl border-l-4 border-warn bg-warn-soft px-4 py-3 text-sm font-medium text-ink"
        >
          <TriangleAlert className="size-4 shrink-0 text-warn" />
          {noHours.map((m) => m.displayName).join(', ')} {noHours.length === 1 ? 'has' : 'have'} no
          working hours, so clients cannot book {noHours.length === 1 ? 'them' : 'these people'}.
          Set hours on the Team page.
        </Link>
      ) : null}
      {owner && unpaid ? (
        <Link
          to="/plan"
          className="flex items-center gap-3 rounded-2xl border-l-4 border-warn bg-warn-soft px-4 py-3 text-sm font-medium text-ink"
        >
          <TriangleAlert className="size-4 shrink-0 text-warn" />
          Your subscription needs attention. See your plan.
        </Link>
      ) : null}
      {owner && trialEnds && trialEnds.getTime() - now < 7 * DAY ? (
        <Link
          to="/plan"
          className="flex items-center gap-3 rounded-2xl border-l-4 border-blue bg-brand-soft px-4 py-3 text-sm font-medium text-ink"
        >
          Your free trial ends on{' '}
          {new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' }).format(trialEnds)}.
          See your plan.
        </Link>
      ) : null}
    </div>
  );
};
