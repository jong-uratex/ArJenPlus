import crypto from 'node:crypto';
import type { Response, Router } from 'express';
import express from 'express';
import { getTotpStatusSummary } from './authRoutes.ts';
import { getDb } from './db.ts';
import {
  type AuthenticatedRequest,
  issueAuthSessionToken,
  requireAuth,
  requireVerifiedWorkspaceAuth,
  signServerToken,
  verifyServerToken,
} from './security.ts';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_CODE_REGEX = /^\d{6}$/;
const BACKUP_CODE_REGEX = /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i;

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(out);
}

function computeHotp(secretBuf: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = binary % 1_000_000;
  return otp.toString().padStart(6, '0');
}

function verifyTotpCode(
  secretBase32: string,
  code: string,
  window = 1
): { valid: boolean; matchedStep: number | null } {
  if (!TOTP_CODE_REGEX.test(code)) {
    return { valid: false, matchedStep: null };
  }
  const secretBuf = base32Decode(secretBase32);
  if (secretBuf.length < 10) {
    return { valid: false, matchedStep: null };
  }
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const candidateBuf = Buffer.from(code, 'utf8');

  for (let offset = -window; offset <= window; offset += 1) {
    const step = currentStep + offset;
    if (step < 0) continue;
    const expected = computeHotp(secretBuf, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false, matchedStep: null };
}

function getEncryptionKey(): Buffer | null {
  const raw = process.env.TOTP_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function sealSecret(secretBase32: string): {
  secretMode: 'plain' | 'aes-256-gcm';
  secretPayload: string;
} {
  const key = getEncryptionKey();
  if (!key) {
    return {
      secretMode: 'plain',
      secretPayload: secretBase32,
    };
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    secretMode: 'aes-256-gcm',
    secretPayload: `${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`,
  };
}

function unsealSecret(secretMode: string, secretPayload: string): string {
  if (secretMode === 'plain') {
    return secretPayload;
  }
  if (secretMode !== 'aes-256-gcm') {
    throw new Error('Unsupported TOTP secret format.');
  }
  const key = getEncryptionKey();
  if (!key) {
    throw new Error(
      'TOTP_ENCRYPTION_KEY is missing from server environment; cannot decrypt authenticator secret.'
    );
  }
  const parts = secretPayload.split(':');
  if (parts.length !== 3) {
    throw new Error('Corrupted encrypted authenticator secret.');
  }
  const [ivB64, tagB64, ctB64] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(ctB64, 'base64url')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = crypto.randomBytes(8);
    let chars = '';
    for (let j = 0; j < 8; j += 1) {
      chars += RECOVERY_ALPHABET[bytes[j] % RECOVERY_ALPHABET.length];
    }
    codes.push(`${chars.slice(0, 4)}-${chars.slice(4, 8)}`);
  }
  return codes;
}

function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashBackupCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(normalized, salt, 32);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

function verifyAndConsumeBackupCode(
  code: string,
  hashes: string[]
): { matched: boolean; remainingHashes: string[] } {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length !== 8) {
    return { matched: false, remainingHashes: hashes };
  }

  let matchedIdx = -1;
  for (let i = 0; i < hashes.length; i += 1) {
    const parts = hashes[i].split(':');
    if (parts.length !== 2) continue;
    const salt = Buffer.from(parts[0], 'hex');
    const expected = Buffer.from(parts[1], 'hex');
    const candidate = crypto.scryptSync(normalized, salt, expected.length);
    if (candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected)) {
      matchedIdx = i;
      break;
    }
  }

  if (matchedIdx === -1) {
    return { matched: false, remainingHashes: hashes };
  }

  return {
    matched: true,
    remainingHashes: hashes.filter((_, idx) => idx !== matchedIdx),
  };
}

// Per-UID rate limiting & TOTP replay guard
const failedAttemptsByUid = new Map<string, { failures: number; lockedUntil: number }>();
const lastVerifiedStepByUid = new Map<string, number>();

function checkRateLimit(uid: string): { allowed: boolean; retryAfterSec: number } {
  const entry = failedAttemptsByUid.get(uid);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailure(uid: string): void {
  const now = Date.now();
  const prev = failedAttemptsByUid.get(uid);
  const failures = prev && prev.lockedUntil <= now ? prev.failures + 1 : 1;
  const lockedUntil = failures >= 5 ? now + 5 * 60 * 1000 : 0;
  failedAttemptsByUid.set(uid, { failures: lockedUntil ? 0 : failures, lockedUntil });
}

function clearFailures(uid: string): void {
  failedAttemptsByUid.delete(uid);
}

interface StoredTotpRow {
  uid: string;
  enabled: number;
  secret_mode: string;
  secret_payload: string;
  backup_code_hashes: string;
  enrolled_at: string;
  last_verified_at: string;
}

function loadStoredTotpRow(uid: string): {
  enabled: boolean;
  secretMode: string;
  secretPayload: string;
  backupCodeHashes: string[];
  enrolledAt: string;
  lastVerifiedAt: string;
} | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT uid, enabled, secret_mode, secret_payload, backup_code_hashes, enrolled_at, last_verified_at
       FROM totp_configs WHERE uid = ?`
    )
    .get(uid) as StoredTotpRow | undefined;

  if (!row || !row.secret_payload) return null;

  let backupCodeHashes: string[] = [];
  try {
    const parsed = JSON.parse(row.backup_code_hashes) as unknown;
    if (Array.isArray(parsed)) {
      backupCodeHashes = parsed.filter((v): v is string => typeof v === 'string' && v.length > 0);
    }
  } catch {
    backupCodeHashes = [];
  }

  return {
    enabled: Boolean(row.enabled),
    secretMode: row.secret_mode,
    secretPayload: row.secret_payload,
    backupCodeHashes,
    enrolledAt: row.enrolled_at,
    lastVerifiedAt: row.last_verified_at,
  };
}

function getUserPasswordUpdatedAt(uid: string): number {
  const db = getDb();
  const row = db
    .prepare('SELECT password_updated_at FROM users WHERE uid = ?')
    .get(uid) as { password_updated_at: number } | undefined;
  return row ? row.password_updated_at : Date.now();
}

export function createTotpRouter(): Router {
  const router = express.Router();

  router.post('/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    res.json(getTotpStatusSummary(user.uid));
  });

  router.post('/setup', requireVerifiedWorkspaceAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const secret = base32Encode(crypto.randomBytes(20));
    const label = user.email || user.uid;
    const otpauthUrl = `otpauth://totp/ArJen%20Plus:${encodeURIComponent(
      label
    )}?secret=${secret}&issuer=ArJen%20Plus&algorithm=SHA1&digits=6&period=30`;

    const setupToken = signServerToken({
      type: 'totp-setup',
      uid: user.uid,
      secret,
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    });

    res.json({
      otpauthUrl,
      manualKey: secret,
      setupToken,
      serverEncrypted: Boolean(getEncryptionKey()),
    });
  });

  router.post('/confirm', requireVerifiedWorkspaceAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { setupToken, code } = (req.body || {}) as {
        setupToken?: unknown;
        code?: unknown;
      };

      if (typeof setupToken !== 'string' || typeof code !== 'string') {
        res.status(400).json({ error: 'Setup token and 6-digit code are required.' });
        return;
      }

      const verifiedSetup = verifyServerToken(setupToken, 'totp-setup');
      if (!verifiedSetup || verifiedSetup.uid !== user.uid || !verifiedSetup.secret) {
        res.status(400).json({ error: 'Authenticator setup expired. Please generate a new QR code.' });
        return;
      }

      const cleanCode = code.trim();
      const totpCheck = verifyTotpCode(verifiedSetup.secret, cleanCode, 1);
      if (!totpCheck.valid || totpCheck.matchedStep === null) {
        res.status(400).json({
          error: 'Invalid 6-digit code. Check your authenticator app and try again.',
        });
        return;
      }

      lastVerifiedStepByUid.set(user.uid, totpCheck.matchedStep);
      clearFailures(user.uid);

      const backupCodes = generateBackupCodes(8);
      const backupCodeHashes = backupCodes.map(hashBackupCode);
      const sealed = sealSecret(verifiedSetup.secret);
      const nowIso = new Date().toISOString();

      const db = getDb();
      db.prepare(
        `INSERT INTO totp_configs (
          uid, enabled, secret_mode, secret_payload, backup_code_hashes,
          enrolled_at, last_verified_at, updated_at
        ) VALUES (?, 1, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(uid) DO UPDATE SET
          enabled = 1,
          secret_mode = excluded.secret_mode,
          secret_payload = excluded.secret_payload,
          backup_code_hashes = excluded.backup_code_hashes,
          enrolled_at = excluded.enrolled_at,
          last_verified_at = excluded.last_verified_at,
          updated_at = excluded.updated_at`
      ).run(
        user.uid,
        sealed.secretMode,
        sealed.secretPayload,
        JSON.stringify(backupCodeHashes),
        nowIso,
        nowIso,
        nowIso
      );

      const sessionToken = signServerToken({
        type: '2fa-session',
        uid: user.uid,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      });
      const authToken = issueAuthSessionToken(user.uid, getUserPasswordUpdatedAt(user.uid), true);

      res.json({
        verified: true,
        sessionToken,
        authToken,
        backupCodes,
        status: {
          enabled: true,
          backupCodesRemaining: backupCodeHashes.length,
          serverEncrypted: sealed.secretMode === 'aes-256-gcm',
          enrolledAt: nowIso,
          lastVerifiedAt: nowIso,
        },
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to confirm authenticator setup.',
      });
    }
  });

  router.post('/verify', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const rate = checkRateLimit(user.uid);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Too many failed codes. Please wait ${rate.retryAfterSec} seconds before retrying.`,
        });
        return;
      }

      const { code } = (req.body || {}) as { code?: unknown };
      if (typeof code !== 'string') {
        res.status(400).json({ error: 'Verification code is required.' });
        return;
      }
      const trimmed = code.trim();

      const stored = loadStoredTotpRow(user.uid);
      if (!stored || !stored.enabled) {
        res.status(404).json({ error: 'Authenticator is not enabled for this account.' });
        return;
      }

      const db = getDb();
      const nowIso = new Date().toISOString();

      if (TOTP_CODE_REGEX.test(trimmed)) {
        const secret = unsealSecret(stored.secretMode, stored.secretPayload);
        const totpCheck = verifyTotpCode(secret, trimmed, 1);
        if (!totpCheck.valid || totpCheck.matchedStep === null) {
          recordFailure(user.uid);
          res.status(401).json({ error: 'Invalid 6-digit authenticator code.' });
          return;
        }
        const lastStep = lastVerifiedStepByUid.get(user.uid);
        if (lastStep !== undefined && totpCheck.matchedStep <= lastStep) {
          res.status(409).json({
            error: 'This 6-digit code was already used. Wait for the next code in your authenticator app.',
          });
          return;
        }
        lastVerifiedStepByUid.set(user.uid, totpCheck.matchedStep);
        clearFailures(user.uid);

        db.prepare('UPDATE totp_configs SET last_verified_at = ?, updated_at = ? WHERE uid = ?').run(
          nowIso,
          nowIso,
          user.uid
        );

        const sessionToken = signServerToken({
          type: '2fa-session',
          uid: user.uid,
          exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        });
        const authToken = issueAuthSessionToken(user.uid, getUserPasswordUpdatedAt(user.uid), true);

        res.json({
          verified: true,
          method: 'totp',
          sessionToken,
          authToken,
          backupCodesRemaining: stored.backupCodeHashes.length,
        });
        return;
      }

      if (BACKUP_CODE_REGEX.test(trimmed)) {
        const recovery = verifyAndConsumeBackupCode(trimmed, stored.backupCodeHashes);
        if (!recovery.matched) {
          recordFailure(user.uid);
          res.status(401).json({ error: 'Invalid or already used backup recovery code.' });
          return;
        }
        clearFailures(user.uid);

        db.prepare(
          `UPDATE totp_configs
           SET backup_code_hashes = ?, last_verified_at = ?, updated_at = ?
           WHERE uid = ?`
        ).run(JSON.stringify(recovery.remainingHashes), nowIso, nowIso, user.uid);

        const sessionToken = signServerToken({
          type: '2fa-session',
          uid: user.uid,
          exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        });
        const authToken = issueAuthSessionToken(user.uid, getUserPasswordUpdatedAt(user.uid), true);

        res.json({
          verified: true,
          method: 'recovery',
          sessionToken,
          authToken,
          backupCodesRemaining: recovery.remainingHashes.length,
        });
        return;
      }

      recordFailure(user.uid);
      res.status(400).json({
        error: 'Enter a 6-digit authenticator code or an 8-character backup recovery code.',
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Authenticator verification failed.',
      });
    }
  });

  router.post(
    '/regenerate-backups',
    requireVerifiedWorkspaceAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.authUser!;
        const rate = checkRateLimit(user.uid);
        if (!rate.allowed) {
          res.status(429).json({
            error: `Too many failed attempts. Try again in ${rate.retryAfterSec}s.`,
          });
          return;
        }

        const { code } = (req.body || {}) as { code?: unknown };
        if (typeof code !== 'string' || !TOTP_CODE_REGEX.test(code.trim())) {
          res.status(400).json({ error: 'Enter your current 6-digit authenticator code.' });
          return;
        }

        const stored = loadStoredTotpRow(user.uid);
        if (!stored || !stored.enabled) {
          res.status(404).json({ error: 'Authenticator is not enabled.' });
          return;
        }

        const secret = unsealSecret(stored.secretMode, stored.secretPayload);
        const check = verifyTotpCode(secret, code.trim(), 1);
        if (!check.valid) {
          recordFailure(user.uid);
          res.status(401).json({ error: 'Invalid 6-digit authenticator code.' });
          return;
        }

        clearFailures(user.uid);
        const backupCodes = generateBackupCodes(8);
        const backupCodeHashes = backupCodes.map(hashBackupCode);
        const nowIso = new Date().toISOString();

        getDb()
          .prepare(
            `UPDATE totp_configs
             SET backup_code_hashes = ?, last_verified_at = ?, updated_at = ?
             WHERE uid = ?`
          )
          .run(JSON.stringify(backupCodeHashes), nowIso, nowIso, user.uid);

        res.json({
          backupCodes,
          backupCodesRemaining: backupCodeHashes.length,
        });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to regenerate backup codes.',
        });
      }
    }
  );

  router.post('/disable', requireVerifiedWorkspaceAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const rate = checkRateLimit(user.uid);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Too many failed attempts. Try again in ${rate.retryAfterSec}s.`,
        });
        return;
      }

      const { code } = (req.body || {}) as { code?: unknown };
      if (typeof code !== 'string') {
        res.status(400).json({ error: 'Enter your 6-digit authenticator code or a backup code.' });
        return;
      }
      const trimmed = code.trim();

      const stored = loadStoredTotpRow(user.uid);
      if (!stored || !stored.enabled) {
        res.json({ disabled: true });
        return;
      }

      let authorized = false;
      if (TOTP_CODE_REGEX.test(trimmed)) {
        const secret = unsealSecret(stored.secretMode, stored.secretPayload);
        const check = verifyTotpCode(secret, trimmed, 1);
        authorized = check.valid;
      } else if (BACKUP_CODE_REGEX.test(trimmed)) {
        const recovery = verifyAndConsumeBackupCode(trimmed, stored.backupCodeHashes);
        authorized = recovery.matched;
      } else {
        recordFailure(user.uid);
        res.status(400).json({ error: 'Enter a valid 6-digit code or backup recovery code.' });
        return;
      }

      if (!authorized) {
        recordFailure(user.uid);
        res.status(401).json({ error: 'Invalid authenticator or backup recovery code.' });
        return;
      }

      clearFailures(user.uid);
      getDb().prepare('DELETE FROM totp_configs WHERE uid = ?').run(user.uid);

      const authToken = issueAuthSessionToken(user.uid, getUserPasswordUpdatedAt(user.uid), true);
      res.json({ disabled: true, authToken });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to disable authenticator.',
      });
    }
  });

  router.post('/verify-session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const { sessionToken } = (req.body || {}) as { sessionToken?: unknown };
    if (typeof sessionToken !== 'string') {
      res.status(401).json({ valid: false });
      return;
    }
    const verified = verifyServerToken(sessionToken, '2fa-session');
    if (!verified || verified.uid !== user.uid) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true });
  });

  return router;
}
