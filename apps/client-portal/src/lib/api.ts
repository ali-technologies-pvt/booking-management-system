import { createPublicApi, type PublicApi } from '@platform/sdk';
import { config } from './config';
import { loadCustomerSession, saveCustomerSession } from './customer-session';

export const createApi = (tenant: string): PublicApi =>
  createPublicApi({
    baseUrl: config.apiUrl,
    tenant,
    getToken: () => loadCustomerSession(tenant)?.accessToken ?? null,
    // Only account calls send the token; a rejected one means the session has ended.
    onUnauthenticated: () => saveCustomerSession(tenant, null),
  });
