import { Hono } from 'hono';
import { integrationKindSchema } from '@platform/contracts';
import { loadEntitlements } from '../console/entitlements';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { AppError } from '../../lib/errors';
import { parse, readJson } from '../../lib/validate';
import { listIntegrations, removeIntegration, saveIntegration } from './integrations.service';

/**
 * The owner connects the business's own WhatsApp and SMS accounts here. Credentials are
 * encrypted before they reach the database and are never sent back to the browser.
 */
export const integrationRoutes = new Hono<AppEnv>()
  .use('*', requireAuth, requirePermission('manageSettings'))
  .get('/', async (c) =>
    c.json({
      data: await listIntegrations(c.var.db, c.env.ENCRYPTION_KEY, c.var.auth.tenantId),
    }),
  )
  .put('/:kind', async (c) => {
    const kind = parse(integrationKindSchema, c.req.param('kind'));
    const raw = await readJson(c.req.raw);
    await assertIntegrationAllowed(c.var.db, c.var.auth.tenantId, kind);
    const status = await saveIntegration(c.var.db, c.env.ENCRYPTION_KEY, c.var.tenant, kind, raw);
    return c.json({ data: status });
  })
  .delete('/:kind', async (c) => {
    const kind = parse(integrationKindSchema, c.req.param('kind'));
    await removeIntegration(c.var.db, c.var.auth.tenantId, kind);
    return c.body(null, 204);
  });

const featureByKind = {
  whatsapp: 'whatsapp',
  sms: 'sms',
  stripe: 'onlinePayments',
  payfast: 'onlinePayments',
} as const;

/** Connecting an account is a plan feature; disconnecting is always allowed. */
const assertIntegrationAllowed = async (
  db: AppEnv['Variables']['db'],
  tenantId: string,
  kind: keyof typeof featureByKind,
) => {
  const plan = await loadEntitlements(db, tenantId);
  if (!plan.features[featureByKind[kind]]) {
    throw new AppError(
      'PLAN_LIMIT',
      `Your ${plan.planName ?? 'current'} plan does not include this. Upgrade to connect it.`,
      { feature: featureByKind[kind] },
    );
  }
};
