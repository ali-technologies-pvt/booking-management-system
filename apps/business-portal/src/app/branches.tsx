import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Branch } from '@platform/contracts';
import { readPickedBranch, writePickedBranch } from '../lib/picked-branch';
import { useSignedIn } from './session';
import { BusinessContext, useBusiness } from './business';

interface BranchesValue {
  /** Every branch this person may see, main branch first. */
  branches: Branch[];
  /** The picked branch, or null for "All branches". */
  current: Branch | null;
  pick: (id: string | null) => void;
  /** True when there is more than one branch to tell apart. */
  multi: boolean;
  nameOf: (id: string | null | undefined) => string | null;
}

const BranchesContext = createContext<BranchesValue | null>(null);

/**
 * Loads the business's branches and keeps the switcher's choice. Changing branch refetches
 * every page's data, since the API narrows lists to the picked branch.
 */
export const BranchesProvider = ({ children }: { children: ReactNode }) => {
  const { api, session } = useSignedIn();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['branches'], queryFn: api.branches, staleTime: 60_000 });
  const branches = useMemo(() => list.data ?? [], [list.data]);
  const [picked, setPicked] = useState<string | null>(readPickedBranch);

  // Someone limited to one branch always works in it; a branch that went away is dropped.
  const allowed = session.user.branchIds ?? null;
  const effective = useMemo(() => {
    if (!list.data) return picked;
    let next = picked;
    if (next && !list.data.some((b) => b.id === next)) next = null;
    if (!next && allowed?.length === 1) next = allowed[0] ?? null;
    return next;
  }, [list.data, picked, allowed]);
  // Requests read the pick from storage, so store the corrected one and load the lists again.
  useEffect(() => {
    if (effective === readPickedBranch()) return;
    writePickedBranch(effective);
    void queryClient.resetQueries({ predicate: (q) => !keep.has(String(q.queryKey[0])) });
  }, [effective, queryClient]);

  const pick = useCallback(
    (id: string | null) => {
      writePickedBranch(id);
      setPicked(id);
      // Every list depends on the branch, so start them all again.
      void queryClient.resetQueries({ predicate: (q) => !keep.has(String(q.queryKey[0])) });
    },
    [queryClient],
  );

  const value = useMemo<BranchesValue>(
    () => ({
      branches,
      current: branches.find((b) => b.id === effective) ?? null,
      pick,
      multi: branches.length > 1,
      nameOf: (id) => branches.find((b) => b.id === id)?.name ?? null,
    }),
    [branches, effective, pick],
  );
  // With one branch picked, every page reads times and money in that branch's own clock and
  // currency (a London branch shows London times in pounds).
  const business = useBusiness();
  const current = value.current;
  const local = useMemo(
    () =>
      current ? { ...business, timezone: current.timezone, currency: current.currency } : business,
    [business, current],
  );
  return (
    <BranchesContext.Provider value={value}>
      <BusinessContext.Provider value={local}>{children}</BusinessContext.Provider>
    </BranchesContext.Provider>
  );
};

/** Queries that do not change with the branch. */
const keep = new Set([
  'business',
  'branches',
  'team-logins',
  'account',
  'me',
  'integrations',
  'notification-setup',
  'support',
  'push-config',
  'push-device',
  'rx-design',
  'services',
  'settings',
  'customer-accounts',
  'promotions',
]);

export const useBranches = (): BranchesValue => {
  const value = useContext(BranchesContext);
  if (!value) throw new Error('useBranches must be used inside BranchesProvider');
  return value;
};
