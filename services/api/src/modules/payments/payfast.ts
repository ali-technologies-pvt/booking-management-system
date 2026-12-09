import type { PayfastConfig } from '@platform/contracts';
import { AppError } from '../../lib/errors';
import type { Fetcher } from './stripe';

/**
 * A small PayFast (Pakistan) client for its hosted checkout ("redirection") flow:
 *
 * 1. The server asks PayFast for a one-time access token for this basket and amount, using the
 *    business's own merchant id and secured key.
 * 2. The client's browser POSTs a form with that token to PayFast's payment page, and pays there
 *    (card, bank account or wallet). Card details never touch this platform.
 * 3. PayFast sends the result to our return address (the browser) and to CHECKOUT_URL (server to
 *    server). Both carry `validation_hash`, a SHA-256 of "basket_id|secured_key|merchant_id|err_code"
 *    that only someone holding the secured key can make, so a forged "paid" is rejected.
 */

const HOSTS = {
  live: 'https://ipg1.apps.net.pk',
  test: 'https://ipguat.apps.net.pk',
} as const;

const host = (config: PayfastConfig) => (config.testMode ? HOSTS.test : HOSTS.live);
export const payfastTokenUrl = (config: PayfastConfig) =>
  `${host(config)}/Ecommerce/api/Transaction/GetAccessToken`;
export const payfastPaymentUrl = (config: PayfastConfig) =>
  `${host(config)}/Ecommerce/api/Transaction/PostTransaction`;

/** PayFast's code for a payment that went through. Some accounts answer "00", most "000". */
const SUCCESS_CODES = new Set(['000', '00']);

/** Rupees as PayFast expects them: "1500" for whole rupees, "1500.50" otherwise. */
export const payfastAmount = (amountMinor: number): string =>
  amountMinor % 100 === 0 ? String(amountMinor / 100) : (amountMinor / 100).toFixed(2);

/** "2026-11-29 18:05:00" in Pakistan time, the format PayFast asks for. */
export const payfastOrderDate = (nowMs: number): string => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(nowMs))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
};

export const getPayfastToken = async (
  config: PayfastConfig,
  basketId: string,
  amountMinor: number,
  fetcher: Fetcher = fetch,
): Promise<string> => {
  let response: Response;
  try {
    response = await fetcher(payfastTokenUrl(config), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        MERCHANT_ID: config.merchantId,
        SECURED_KEY: config.securedKey,
        BASKET_ID: basketId,
        TXNAMT: payfastAmount(amountMinor),
        CURRENCY_CODE: 'PKR',
      }).toString(),
    });
  } catch {
    throw new AppError('INTERNAL_ERROR', 'Could not reach PayFast. Please try again.');
  }
  const json = (await response.json().catch(() => null)) as {
    ACCESS_TOKEN?: string;
    token?: string;
  } | null;
  const token = json?.ACCESS_TOKEN ?? json?.token;
  if (!response.ok || !token) {
    // Usually a wrong merchant id or secured key. Logged for the business, not shown to clients.
    console.error('payfast token error', response.status);
    throw new AppError(
      'INTERNAL_ERROR',
      'PayFast refused this payment. Please try again or pay at the clinic.',
    );
  }
  return token;
};

export interface PayfastFormRequest {
  basketId: string;
  amountMinor: number;
  description: string;
  customerEmail: string;
  /** E.164, e.g. +923001234567. */
  customerPhone: string;
  /** Where the client's browser comes back to, with the result in the query string. */
  returnUrl: string;
  /** Where PayFast tells the server the result (instant payment notification). */
  notifyUrl: string;
  nowMs: number;
}

/** The form the browser POSTs to PayFast's payment page. */
export const payfastFormFields = (
  config: PayfastConfig,
  token: string,
  request: PayfastFormRequest,
): Record<string, string> => ({
  MERCHANT_ID: config.merchantId,
  MERCHANT_NAME: config.merchantName,
  TOKEN: token,
  PROCCODE: '00',
  TXNAMT: payfastAmount(request.amountMinor),
  CURRENCY_CODE: 'PKR',
  CUSTOMER_MOBILE_NO: request.customerPhone.replace(/^\+/, ''),
  CUSTOMER_EMAIL_ADDRESS: request.customerEmail,
  SIGNATURE: request.basketId,
  VERSION: 'BOOKING-PLATFORM-1.0',
  TXNDESC: request.description.slice(0, 100),
  SUCCESS_URL: request.returnUrl,
  FAILURE_URL: request.returnUrl,
  CHECKOUT_URL: request.notifyUrl,
  BASKET_ID: request.basketId,
  ORDER_DATE: payfastOrderDate(request.nowMs),
  TRAN_TYPE: 'ECOMM_PURCHASE',
});

const sha256Hex = async (text: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

export const payfastValidationHash = (
  config: PayfastConfig,
  basketId: string,
  errCode: string,
): Promise<string> => sha256Hex(`${basketId}|${config.securedKey}|${config.merchantId}|${errCode}`);

/** Constant-time comparison of two hex strings. */
const sameHex = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export interface PayfastResult {
  basketId: string;
  paid: boolean;
  transactionId: string | null;
}

/**
 * Reads PayFast's result from the query string or form it sent. Returns null when the
 * validation hash is missing or wrong, so nothing unverified is trusted.
 */
export const readPayfastResult = async (
  config: PayfastConfig,
  params: Record<string, string | undefined>,
): Promise<PayfastResult | null> => {
  const basketId = params.basket_id ?? params.BASKET_ID;
  const errCode = params.err_code ?? params.ERR_CODE;
  const hash = (params.validation_hash ?? params.VALIDATION_HASH)?.toLowerCase();
  if (!basketId || errCode === undefined || !hash) return null;
  const expected = await payfastValidationHash(config, basketId, errCode);
  if (!sameHex(expected, hash)) return null;
  return {
    basketId,
    paid: SUCCESS_CODES.has(errCode),
    transactionId: params.transaction_id ?? params.TRANSACTION_ID ?? null,
  };
};
