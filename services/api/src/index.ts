import { createApp } from './app';
import type { Env } from './env';

// Durable Object classes are deployed with this worker; wrangler.jsonc binds them.
export { CalendarDO, TenantEventsDO } from '@platform/realtime';

const app = createApp();

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
