import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.ts';

const UID_SAFE_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

// Read secret from environment or generate an in-memory ephemeral fallback (not persisted in .env.example)
const SERVER_SIGNING_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() ||
  process.env.TOTP_ENCRYPTION_KEY?.trim() ||
  crypto.randomBytes(32).toString('hex');

export interface AuthenticatedUserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
  hasPassword: boolean;
  twoFactorVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUserRecord;
}

export interface AuthTokenPayload {
  type: 'auth-session' | 'totp-setup' | '2fa-session';
  uid: string;
  pwdAt?: number;
  tfa?: boolean;
  secret?: string;
  exp: number;
}

export function signServerToken(payload: AuthTokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifyServerToken(
  token: string,
  expectedType: AuthTokenPayload['type']
): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SERVER_SIGNING_SECRET)
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (
      parsed.type !== expectedType ||
      !parsed.uid ||
      !UID_SAFE_REGEX.test(parsed.uid) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  try {
    const salt = Buffer.from(parts[0], 'hex');
    const expected = Buffer.from(parts[1], 'hex');
    if (salt.length === 0 || expected.length === 0) return false;
    const candidate = crypto.scryptSync(password, salt, expected.length);
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

interface DbUserRow {
  uid: string;
  email: string;
  display_name: string;
  photo_url: string;
  password_hash: string;
  email_verified: number;
  password_updated_at: number;
}

interface DbTotpRow {
  enabled: number;
}

export function resolveAuthenticatedUser(req: Request): AuthenticatedUserRecord | null {
  const token = extractBearerToken(req);
  if (!token) return null;

  const payload = verifyServerToken(token, 'auth-session');
  if (!payload) return null;

  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT uid, email, display_name, photo_url, password_hash, email_verified, password_updated_at
       FROM users WHERE uid = ?`
    )
    .get(payload.uid) as DbUserRow | undefined;

  if (!userRow) return null;

  // Invalidate previously issued tokens if password was changed or reset
  if (typeof payload.pwdAt === 'number' && payload.pwdAt < userRow.password_updated_at) {
    return null;
  }

  const totpRow = db
    .prepare('SELECT enabled FROM totp_configs WHERE uid = ?')
    .get(userRow.uid) as DbTotpRow | undefined;
  const totpEnabled = Boolean(totpRow?.enabled);

  return {
    uid: userRow.uid,
    email: userRow.email,
    displayName: userRow.display_name,
    photoURL: userRow.photo_url || '',
    emailVerified: Boolean(userRow.email_verified),
    hasPassword: Boolean(userRow.password_hash),
    twoFactorVerified: !totpEnabled || Boolean(payload.tfa),
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireVerifiedWorkspaceAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const user = resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  if (!user.twoFactorVerified) {
    res.status(403).json({
      error: 'Two-factor authentication verification is required before accessing your workspace.',
    });
    return;
  }
  req.authUser = user;
  next();
}

export function issueAuthSessionToken(
  uid: string,
  passwordUpdatedAt: number,
  twoFactorVerified: boolean
): string {
  return signServerToken({
    type: 'auth-session',
    uid,
    pwdAt: passwordUpdatedAt,
    tfa: twoFactorVerified,
    exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
  });
}

// Generic rate-limiting helper keyed by IP or action+identifier
const rateLimiterBuckets = new Map<string, { count: number; lockedUntil: number; windowStart: number }>();

export function checkSlidingRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  lockMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateLimiterBuckets.get(key);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (now - entry.windowStart > windowMs) {
    rateLimiterBuckets.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxAttempts) {
    entry.lockedUntil = now + lockMs;
    rateLimiterBuckets.set(key, entry);
    return { allowed: false, retryAfterSec: Math.ceil(lockMs / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordRateLimitAttempt(
  key: string,
  maxAttempts: number,
  windowMs: number,
  lockMs: number
): void {
  const now = Date.now();
  const prev = rateLimiterBuckets.get(key);
  if (!prev || now - prev.windowStart > windowMs || (prev.lockedUntil > 0 && prev.lockedUntil <= now)) {
    rateLimiterBuckets.set(key, { count: 1, lockedUntil: 0, windowStart: now });
    return;
  }
  const nextCount = prev.count + 1;
  const lockedUntil = nextCount >= maxAttempts ? now + lockMs : 0;
  rateLimiterBuckets.set(key, {
    count: nextCount,
    lockedUntil,
    windowStart: prev.windowStart,
  });
}

export function clearRateLimitAttempts(key: string): void {
  rateLimiterBuckets.delete(key);
}
