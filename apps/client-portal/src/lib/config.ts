/** Build-time settings from .env files (see .env.example). */
export const config = {
  apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8787',
  rootDomain: import.meta.env.VITE_ROOT_DOMAIN ?? 'localhost',
  defaultTenant: import.meta.env.VITE_DEFAULT_TENANT ?? '',
};

/** Full address of a stored photo; the API gives paths like /v1/media/<key>. */
export const mediaUrl = (path: string): string => `${config.apiUrl.replace(/\/+$/, '')}${path}`;
