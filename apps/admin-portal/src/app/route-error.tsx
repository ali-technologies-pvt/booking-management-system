import { useRouteError } from 'react-router';
import { ErrorScreen } from '@platform/ui';

/** Shown instead of the router's developer error page. */
export const RouteError = () => (
  <ErrorScreen error={useRouteError()} homeHref={import.meta.env.BASE_URL} />
);
