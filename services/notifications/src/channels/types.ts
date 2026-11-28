/** Result of one delivery attempt. `retryable` failures go back on the queue. */
export type SendResult =
  { ok: true; providerRef: string | null } | { ok: false; retryable: boolean; error: string };

/** Lets tests replace the network. Workers' global fetch is used in production. */
export type Fetcher = typeof fetch;

/** 5xx and 429 are temporary; 4xx means the request itself is wrong and retrying won't help. */
export const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;

export const failure = async (response: Response): Promise<SendResult> => {
  const body = await response.text().catch(() => '');
  return {
    ok: false,
    retryable: isRetryableStatus(response.status),
    error: `HTTP ${response.status}: ${body.slice(0, 300)}`,
  };
};
