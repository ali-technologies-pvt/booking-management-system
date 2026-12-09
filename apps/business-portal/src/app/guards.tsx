import { useState, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { can, type Permission } from '@platform/contracts';
import { BranchesProvider } from './branches';
import { BusinessProvider } from './business';
import { useSession, useSignedIn } from './session';

/** Sends signed-out visitors to the sign-in page, then loads their business. */
export const RequireSession = () => {
  const { session } = useSession();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <BusinessProvider>
      <BranchesProvider>
        <Outlet />
      </BranchesProvider>
    </BusinessProvider>
  );
};

/**
 * Keeps people who arrive already signed in away from the sign-in and sign-up pages.
 * Only the session at arrival counts, so the page can send a new sign-in where it wants.
 */
export const RedirectIfSignedIn = ({ children }: { children: ReactNode }) => {
  const { session } = useSession();
  const [signedInOnArrival] = useState(session !== null);
  return signedInOnArrival ? <Navigate to="/" replace /> : children;
};

/** Hides a page from roles that cannot use it (the server enforces this too). */
export const RequirePermission = ({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) => {
  const { session } = useSignedIn();
  return can(session.user.role, permission) ? children : <Navigate to="/" replace />;
};
