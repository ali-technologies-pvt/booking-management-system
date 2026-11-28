import type {
  PlatformLoginInput,
  PlatformSession,
  PlatformStats,
  SetTenantStatusInput,
  TenantDetail,
  TenantListQuery,
  TenantSummary,
} from '@platform/contracts';
import { HttpClient, type ClientOptions } from './client';

/** Calls used by the Super Admin Portal. Needs a platform admin session. */
export const createPlatformApi = (options: ClientOptions) => {
  const http = new HttpClient(options);
  return {
    login: (input: PlatformLoginInput) =>
      http.post<PlatformSession>('/v1/platform/auth/login', input),
    stats: () => http.get<PlatformStats>('/v1/platform/stats'),
    tenants: (query: TenantListQuery = {}) =>
      http.get<TenantSummary[]>('/v1/platform/tenants', query),
    tenant: (id: string) => http.get<TenantDetail>(`/v1/platform/tenants/${id}`),
    setTenantStatus: (id: string, input: SetTenantStatusInput) =>
      http.patch<TenantDetail>(`/v1/platform/tenants/${id}/status`, input),
  };
};
export type PlatformApi = ReturnType<typeof createPlatformApi>;
