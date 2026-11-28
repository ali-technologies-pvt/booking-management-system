import { createPublicApi, type PublicApi } from '@platform/sdk';
import { config } from './config';

export const createApi = (tenant: string): PublicApi =>
  createPublicApi({ baseUrl: config.apiUrl, tenant });
