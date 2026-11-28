import { sign, verify } from 'hono/jwt';
import { roleSchema } from '@platform/contracts';
import type { AuthContext } from '../env';
import { AppError } from './errors';

/** Access tokens are short-lived; the Business Portal asks the user to sign in again after this. */
export const ACCESS_TOKEN_HOURS = 12;

export const issueAccessToken = async (auth: AuthContext, secret: string, nowMs = Date.now()) => {
  const expiresAtSec = Math.floor(nowMs / 1000) + ACCESS_TOKEN_HOURS * 3600;
  const token = await sign(
    { sub: auth.userId, tid: auth.tenantId, role: auth.role, exp: expiresAtSec },
    secret,
    'HS256',
  );
  return { token, expiresAt: new Date(expiresAtSec * 1000).toISOString() };
};

export const readAccessToken = async (token: string, secret: string): Promise<AuthContext> => {
  try {
    const payload = await verify(token, secret, 'HS256');
    const role = roleSchema.parse(payload.role);
    if (typeof payload.sub !== 'string' || typeof payload.tid !== 'string' || payload.aud) {
      throw new Error('Token is missing claims');
    }
    return { userId: payload.sub, tenantId: payload.tid, role };
  } catch {
    throw new AppError('UNAUTHENTICATED', 'Please sign in again');
  }
};

/** Super Admin Portal tokens carry a different audience, so they never work on business routes. */
const PLATFORM_AUDIENCE = 'platform';
export const PLATFORM_TOKEN_HOURS = 8;

export const issuePlatformToken = async (adminId: string, secret: string, nowMs = Date.now()) => {
  const expiresAtSec = Math.floor(nowMs / 1000) + PLATFORM_TOKEN_HOURS * 3600;
  const token = await sign(
    { sub: adminId, aud: PLATFORM_AUDIENCE, exp: expiresAtSec },
    secret,
    'HS256',
  );
  return { token, expiresAt: new Date(expiresAtSec * 1000).toISOString() };
};

export const readPlatformToken = async (token: string, secret: string): Promise<string> => {
  try {
    const payload = await verify(token, secret, 'HS256');
    if (payload.aud !== PLATFORM_AUDIENCE || typeof payload.sub !== 'string') {
      throw new Error('Not a platform token');
    }
    return payload.sub;
  } catch {
    throw new AppError('UNAUTHENTICATED', 'Please sign in again');
  }
};
