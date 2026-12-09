import { useRouteError } from 'react-router';
import { ErrorScreen } from '@platform/ui';
import { detectTenant, pathPrefix } from '../lib/tenant';

const tenant = detectTenant();

/** Shown instead of the router's developer error page. */
export const RouteError = () => (
  <ErrorScreen
    error={useRouteError()}
    homeHref={pathPrefix && tenant ? `${pathPrefix}/${tenant}/` : '/'}
  />
);
