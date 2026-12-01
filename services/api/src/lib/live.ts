import type { Env } from '../env';

type LiveEvent = Parameters<ReturnType<Env['EVENTS']['get']>['broadcast']>[0];

/**
 * Tells every open screen of this business that something changed. Best effort: a failed
 * broadcast is logged and never fails the request that caused it.
 */
export const publishLive = async (env: Env, tenantId: string, event: LiveEvent): Promise<void> => {
  try {
    await env.EVENTS.get(env.EVENTS.idFromName(tenantId)).broadcast(event);
  } catch (error) {
    console.error('live update failed', String(error));
  }
};
