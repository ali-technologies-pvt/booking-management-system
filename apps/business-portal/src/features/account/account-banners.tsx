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
  if (!plan.data) return null;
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
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-navy px-4 py-3 text-sm text-white">
          <LifeBuoy className="size-4 shrink-0 text-sky" />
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
            className="rounded-lg bg-white px-3 py-1.5 font-semibold text-navy hover:bg-sky"
          >
            End session
          </button>
        </div>
      ) : null}
      {announcement ? (
        <div className="flex items-center gap-3 rounded-2xl bg-blue px-4 py-3 text-sm text-white">
          <Megaphone className="size-4 shrink-0" />
          <p>{announcement}</p>
        </div>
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
