import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import express from 'express';
import { getDb } from './db.ts';
import {
  type AuthenticatedRequest,
  checkSlidingRateLimit,
  clearRateLimitAttempts,
  hashPassword,
  issueAuthSessionToken,
  recordRateLimitAttempt,
  requireAuth,
  requireVerifiedWorkspaceAuth,
  verifyPassword,
} from './security.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface UserRow {
  uid: string;
  email: string;
  display_name: string;
  photo_url: string;
  password_hash: string;
  email_verified: number;
  password_updated_at: number;
}

interface TotpSummaryRow {
  enabled: number;
  backup_code_hashes: string;
  enrolled_at: string;
  last_verified_at: string;
}

function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

export function getTotpStatusSummary(uid: string): {
  enabled: boolean;
  backupCodesRemaining: number;
  serverEncrypted: boolean;
  enrolledAt?: string;
  lastVerifiedAt?: string;
} {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT enabled, backup_code_hashes, enrolled_at, last_verified_at
       FROM totp_configs WHERE uid = ?`
    )
    .get(uid) as TotpSummaryRow | undefined;

  let backupCodesRemaining = 0;
  if (row?.backup_code_hashes) {
    try {
      const parsed = JSON.parse(row.backup_code_hashes) as unknown;
      if (Array.isArray(parsed)) {
        backupCodesRemaining = parsed.length;
      }
    } catch {
      backupCodesRemaining = 0;
    }
  }

  return {
    enabled: Boolean(row?.enabled),
    backupCodesRemaining,
    serverEncrypted: Boolean(process.env.TOTP_ENCRYPTION_KEY?.trim()),
    enrolledAt: row?.enrolled_at || undefined,
    lastVerifiedAt: row?.last_verified_at || undefined,
  };
}

export function createAuthRouter(): Router {
  const router = express.Router();

  router.post('/register', (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const rateKey = `reg:${ip}`;
      const rate = checkSlidingRateLimit(rateKey, 10, 15 * 60 * 1000, 15 * 60 * 1000);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Too many registration attempts. Please try again in ${rate.retryAfterSec}s.`,
        });
        return;
      }
      recordRateLimitAttempt(rateKey, 10, 15 * 60 * 1000, 15 * 60 * 1000);

      const { fullName, email, password } = (req.body || {}) as {
        fullName?: unknown;
        email?: unknown;
        password?: unknown;
      };

      const cleanName = typeof fullName === 'string' ? fullName.trim().slice(0, 120) : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : '';
      const cleanPassword = typeof password === 'string' ? password : '';

      if (!cleanName) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (cleanPassword.length < 8 || cleanPassword.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const db = getDb();
      const existing = db
        .prepare('SELECT uid FROM users WHERE email = ?')
        .get(cleanEmail) as { uid: string } | undefined;

      if (existing) {
        res.status(409).json({
          error: 'An account with this email already exists. Try signing in instead.',
        });
        return;
      }

      const uid = crypto.randomUUID();
      const passwordHash = hashPassword(cleanPassword);
      const nowIso = new Date().toISOString();
      const pwdUpdatedAt = Date.now();

      db.prepare(
        `INSERT INTO users (
          uid, email, display_name, photo_url, password_hash,
          email_verified, password_updated_at, created_at, updated_at, last_login_at
        ) VALUES (?, ?, ?, '', ?, 0, ?, ?, ?, ?)`
      ).run(uid, cleanEmail, cleanName, passwordHash, pwdUpdatedAt, nowIso, nowIso, nowIso);

      const authToken = issueAuthSessionToken(uid, pwdUpdatedAt, true);
      res.status(201).json({
        user: {
          uid,
          email: cleanEmail,
          displayName: cleanName,
          photoURL: '',
          emailVerified: false,
          hasPassword: true,
        },
        authToken,
        totpStatus: getTotpStatusSummary(uid),
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to create account.',
      });
    }
  });

  router.post('/login', (req: Request, res: Response) => {
    try {
      const { email, password } = (req.body || {}) as {
        email?: unknown;
        password?: unknown;
      };

      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : '';
      const cleanPassword = typeof password === 'string' ? password : '';

      if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail) || !cleanPassword) {
        res.status(400).json({ error: 'Please enter both your email and password.' });
        return;
      }

      const ip = getClientIp(req);
      const rateKey = `login:${ip}:${cleanEmail}`;
      const rate = checkSlidingRateLimit(rateKey, 5, 10 * 60 * 1000, 5 * 60 * 1000);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Too many failed sign-in attempts. Please wait ${rate.retryAfterSec} seconds before retrying.`,
        });
        return;
      }

      const db = getDb();
      const row = db
        .prepare(
          `SELECT uid, email, display_name, photo_url, password_hash, email_verified, password_updated_at
           FROM users WHERE email = ?`
        )
        .get(cleanEmail) as UserRow | undefined;

      if (!row || !verifyPassword(cleanPassword, row.password_hash)) {
        recordRateLimitAttempt(rateKey, 5, 10 * 60 * 1000, 5 * 60 * 1000);
        res.status(401).json({
          error: 'Incorrect email or password. Please check your credentials and try again.',
        });
        return;
      }

      clearRateLimitAttempts(rateKey);
      const nowIso = new Date().toISOString();
      db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE uid = ?').run(
        nowIso,
        nowIso,
        row.uid
      );

      const totpStatus = getTotpStatusSummary(row.uid);
      const authToken = issueAuthSessionToken(
        row.uid,
        row.password_updated_at,
        !totpStatus.enabled
      );

      res.json({
        user: {
          uid: row.uid,
          email: row.email,
          displayName: row.display_name,
          photoURL: row.photo_url || '',
          emailVerified: Boolean(row.email_verified),
          hasPassword: true,
        },
        authToken,
        totpStatus,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to sign in.',
      });
    }
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const totpStatus = getTotpStatusSummary(user.uid);
    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        emailVerified: user.emailVerified,
        hasPassword: user.hasPassword,
      },
      totpStatus,
      twoFactorVerified: user.twoFactorVerified,
    });
  });

  router.post('/change-password', requireVerifiedWorkspaceAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { currentPassword, newPassword } = (req.body || {}) as {
        currentPassword?: unknown;
        newPassword?: unknown;
      };

      const cur = typeof currentPassword === 'string' ? currentPassword : '';
      const next = typeof newPassword === 'string' ? newPassword : '';

      if (!cur) {
        res.status(400).json({ error: 'Enter your current password.' });
        return;
      }
      if (next.length < 8 || next.length > 128) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }

      const db = getDb();
      const row = db
        .prepare('SELECT password_hash FROM users WHERE uid = ?')
        .get(user.uid) as { password_hash: string } | undefined;

      if (!row || !verifyPassword(cur, row.password_hash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }

      const nextHash = hashPassword(next);
      const nextPwdUpdatedAt = Date.now();
      const nowIso = new Date().toISOString();

      db.prepare(
        `UPDATE users SET password_hash = ?, password_updated_at = ?, updated_at = ? WHERE uid = ?`
      ).run(nextHash, nextPwdUpdatedAt, nowIso, user.uid);

      const authToken = issueAuthSessionToken(user.uid, nextPwdUpdatedAt, true);
      res.json({ ok: true, authToken });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to update password.',
      });
    }
  });

  router.post('/forgot-password', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rateKey = `forgot:${ip}`;
    const rate = checkSlidingRateLimit(rateKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many reset requests. Please try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }
    recordRateLimitAttempt(rateKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);

    const { email } = (req.body || {}) as { email?: unknown };
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    res.json({
      ok: true,
      message:
        'Password reset emails require an outbound SMTP relay configured on your server. If you host this app without SMTP, ask your server administrator to reset the account password or change it while signed in under Security & 2FA.',
    });
  });

  router.post('/send-verification', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(400).json({
      error:
        'Outbound email delivery is not configured on this self-hosted server. Configure SMTP on your Hostinger environment to send verification emails.',
    });
  });

  return router;
}
