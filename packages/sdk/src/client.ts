import type { ErrorCode } from '@platform/contracts';

/** An API error with its stable code, a message safe to show, and per-field problems. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
    readonly fields: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }

  /** Message for one form field, e.g. fieldError('client.phone'). */
  fieldError(path: string): string | undefined {
    return this.fields.find((f) => f.path === path)?.message;
  }
}

export interface ClientOptions {
  baseUrl: string;
  /** Business slug for public calls; sent as X-Tenant. */
  tenant?: string;
  /** Returns the current access token for signed-in calls. */
  getToken?: () => string | null;
  /** The branch picked in the Business Portal's switcher; sent as X-Branch. */
  getBranch?: () => string | null;
  /** Called on 401 so the app can send the user to the sign-in page. */
  onUnauthenticated?: () => void;
  fetcher?: typeof fetch;
}

type Query = Record<string, string | number | undefined>;

export class HttpClient {
  constructor(private readonly options: ClientOptions) {}

  get<T>(path: string, query?: Query) {
    return this.request<T>('GET', path, undefined, query);
  }
  post<T>(path: string, body?: unknown) {
    return this.request<T>('POST', path, body);
  }
  put<T>(path: string, body?: unknown) {
    return this.request<T>('PUT', path, body);
  }
  patch<T>(path: string, body?: unknown) {
    return this.request<T>('PATCH', path, body);
  }
  /** Sends a multipart form (file uploads). The browser sets the boundary header. */
  upload<T>(path: string, form: FormData) {
    return this.request<T>('POST', path, form);
  }
  delete<T>(path: string, query?: Query) {
    return this.request<T>('DELETE', path, undefined, query);
  }

  /** Downloads a private file (a patient photo, a letterhead) with the signed-in token. */
  async blob(path: string): Promise<Blob> {
    const headers: Record<string, string> = {};
    if (this.options.tenant) headers['X-Tenant'] = this.options.tenant;
    const token = this.options.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await (this.options.fetcher ?? fetch)(this.url(path), { headers }).catch(
      () => null,
    );
    if (!response?.ok) {
      throw new ApiRequestError(
        response?.status ?? 0,
        'NOT_FOUND',
        'This file could not be loaded.',
      );
    }
    return response.blob();
  }

  /** A full API address, for links the browser opens itself (downloads, calendar files). */
  href(path: string, query?: Query): string {
    return this.url(path, query);
  }

  /** URL for a WebSocket on the same API host. */
  socketUrl(path: string, query?: Query): string {
    const url = this.url(path, query);
    return url.replace(/^http/, 'ws');
  }

  private url(path: string, query?: Query): string {
    // Joined as text so a base with a path (https://example.com/api) keeps it.
    const url = new URL(`${this.options.baseUrl.replace(/\/+$/, '')}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    query?: Query,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (this.options.tenant) headers['X-Tenant'] = this.options.tenant;
    const token = this.options.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    const branch = this.options.getBranch?.();
    if (branch) headers['X-Branch'] = branch;

    let response: Response;
    try {
      response = await (this.options.fetcher ?? fetch)(this.url(path, query), {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      });
    } catch {
      throw new ApiRequestError(
        0,
        'NETWORK_ERROR',
        'No connection. Check your internet and try again.',
      );
    }

    if (response.status === 204) return undefined as T;
    const json = (await response.json().catch(() => null)) as {
      data?: T;
      error?: {
        code: ErrorCode;
        message: string;
        details?: { fields?: { path: string; message: string }[] };
      };
    } | null;

    if (!response.ok || !json || json.error) {
      if (response.status === 401) this.options.onUnauthenticated?.();
      const error = json?.error;
      throw new ApiRequestError(
        response.status,
        error?.code ?? 'INTERNAL_ERROR',
        error?.message ?? 'Something went wrong. Please try again.',
        error?.details?.fields ?? [],
      );
    }
    return json.data as T;
  }
}
