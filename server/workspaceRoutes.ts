import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import express from 'express';
import { getDb } from './db.ts';
import {
  type AuthenticatedRequest,
  requireVerifiedWorkspaceAuth,
  resolveAuthenticatedUser,
} from './security.ts';

const ID_SAFE_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const SLUG_SAFE_REGEX = /^[a-z0-9-]{3,64}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_CARD_BANNER_URL = '/assets/default-card-banner.jpg';
const DEFAULT_BANNER_POSITION = '50% 50%';
const DEFAULT_BANNER_ANIMATION = 'slice-kenburns';

const VALID_CARD_THEMES = new Set([
  'classic-blue',
  'deep-navy',
  'emerald-corporate',
  'slate-minimal',
]);

const VALID_BANNER_ANIMATIONS = new Set([
  'slice-kenburns',
  'zoom-pan',
  'wave-ripple',
  'curtain-split',
  'parallax-glow',
]);

const VALID_QR_TYPES = new Set(['url', 'text', 'wifi', 'vcard', 'email']);
const VALID_SHORTENER_PROVIDERS = new Set([
  'native',
  'shlink',
  'kutt',
  'portable',
  'yourls',
  'uratex-portable',
]);
const VALID_ACTIVITY_TOOLS = new Set([
  'profile',
  'security',
  'card',
  'qr',
  'shortener',
  'signature',
  'logos',
]);

const METRIC_COLUMNS: Record<string, string> = {
  qrGenerated: 'qr_generated',
  linksShortened: 'links_shortened',
  signaturesCreated: 'signatures_created',
  logosDownloaded: 'logos_downloaded',
};

const LIMITS = {
  ID_MAX: 128,
  EMAIL_MAX: 254,
  DISPLAY_NAME_MAX: 120,
  AVATAR_MAX: 80000,
  BANNER_MAX: 120000,
  LABEL_MAX: 120,
  PAYLOAD_MAX: 2048,
  URL_MAX: 2048,
  WEBSITE_MAX: 512,
  BIO_MAX: 320,
  SLUG_MAX: 64,
  COMPANY_MAX: 160,
  ADDRESS_MAX: 300,
  CONTACT_MAX: 64,
  ACTION_MAX: 160,
  DETAIL_MAX: 240,
} as const;

function sanitizeId(raw: unknown, prefix: string): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, LIMITS.ID_MAX);
  if (ID_SAFE_REGEX.test(cleaned)) return cleaned;
  return `${prefix}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
}

function sanitizeCardSlug(raw: string, fallback = 'arjen-card'): string {
  const normalized = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LIMITS.SLUG_MAX);
  if (normalized.length >= 3) return normalized;
  return `${fallback.replace(/[^a-z0-9-]+/g, '-').slice(0, 50)}-card`.slice(0, LIMITS.SLUG_MAX);
}

function generateDefaultCardSlug(fullName: string, email: string, uid: string): string {
  const baseSource =
    fullName.trim() ||
    (email ? email.split('@')[0] : '') ||
    `user-${uid.slice(0, 6).toLowerCase()}`;
  return sanitizeCardSlug(baseSource, `user-${uid.slice(0, 6).toLowerCase()}`);
}

function generateRandomShortSlug(length = 6): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += alphabet.charAt(bytes[i] % alphabet.length);
  }
  return result;
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_REGEX.test(trimmed) ? trimmed : fallback;
}

function normalizeBannerPosition(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_BANNER_POSITION;
  const match = value.trim().match(/^(100|[1-9]?[0-9])%\s+(100|[1-9]?[0-9])%$/);
  if (!match) return DEFAULT_BANNER_POSITION;
  return `${match[1]}% ${match[2]}%`;
}

function normalizeBannerAnimation(value: unknown): string {
  if (typeof value === 'string' && VALID_BANNER_ANIMATIONS.has(value)) {
    return value;
  }
  return DEFAULT_BANNER_ANIMATION;
}

function strField(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function themeDefaultAccent(theme: string): string {
  switch (theme) {
    case 'deep-navy':
      return '#002B5C';
    case 'emerald-corporate':
      return '#0F766E';
    case 'slate-minimal':
      return '#1E293B';
    default:
      return '#0054A6';
  }
}

export function createWorkspaceRouter(): Router {
  const router = express.Router();
  router.use(requireVerifiedWorkspaceAuth);

  // GET /api/workspace — load full user workspace
  router.get('/', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const db = getDb();

      const metricsRow = db
        .prepare(
          `SELECT qr_generated, links_shortened, signatures_created, logos_downloaded
           FROM suite_metrics WHERE owner_id = ?`
        )
        .get(user.uid) as
        | {
            qr_generated: number;
            links_shortened: number;
            signatures_created: number;
            logos_downloaded: number;
          }
        | undefined;

      const metrics = metricsRow
        ? {
            qrGenerated: Number(metricsRow.qr_generated) || 0,
            linksShortened: Number(metricsRow.links_shortened) || 0,
            signaturesCreated: Number(metricsRow.signatures_created) || 0,
            logosDownloaded: Number(metricsRow.logos_downloaded) || 0,
          }
        : {
            qrGenerated: 0,
            linksShortened: 0,
            signaturesCreated: 0,
            logosDownloaded: 0,
          };

      const profRow = db
        .prepare(
          `SELECT full_name, job_title, department, company, office_location, email,
                  mobile_phone, work_phone, website, bio, linkedin_url, facebook_url,
                  viber_number, whatsapp_number, avatar_url, banner_url, banner_position,
                  banner_animation, card_slug, card_theme, accent_color, card_published, updated_at
           FROM employee_profiles WHERE owner_id = ?`
        )
        .get(user.uid) as Record<string, unknown> | undefined;

      const defaultSlug = generateDefaultCardSlug(user.displayName, user.email, user.uid);
      const employeeProfile = profRow
        ? {
            fullName: String(profRow.full_name ?? ''),
            jobTitle: String(profRow.job_title ?? ''),
            department: String(profRow.department ?? ''),
            company: String(profRow.company ?? ''),
            officeLocation: String(profRow.office_location ?? ''),
            email: String(profRow.email ?? ''),
            mobilePhone: String(profRow.mobile_phone ?? ''),
            workPhone: String(profRow.work_phone ?? ''),
            website: String(profRow.website ?? ''),
            bio: String(profRow.bio ?? ''),
            linkedinUrl: String(profRow.linkedin_url ?? ''),
            facebookUrl: String(profRow.facebook_url ?? ''),
            viberNumber: String(profRow.viber_number ?? ''),
            whatsappNumber: String(profRow.whatsapp_number ?? ''),
            avatarUrl: String(profRow.avatar_url ?? ''),
            bannerUrl:
              typeof profRow.banner_url === 'string' && profRow.banner_url.trim()
                ? profRow.banner_url
                : DEFAULT_CARD_BANNER_URL,
            bannerPosition: normalizeBannerPosition(profRow.banner_position),
            bannerAnimation: normalizeBannerAnimation(profRow.banner_animation),
            cardSlug: String(profRow.card_slug ?? defaultSlug),
            cardTheme: VALID_CARD_THEMES.has(String(profRow.card_theme))
              ? String(profRow.card_theme)
              : 'classic-blue',
            accentColor: String(profRow.accent_color ?? '#0054A6'),
            cardPublished: Boolean(profRow.card_published),
            updatedAt: String(profRow.updated_at ?? new Date().toISOString()),
          }
        : {
            fullName: user.displayName.slice(0, LIMITS.DISPLAY_NAME_MAX),
            jobTitle: '',
            department: '',
            company: '',
            officeLocation: '',
            email: user.email.slice(0, LIMITS.EMAIL_MAX),
            mobilePhone: '',
            workPhone: '',
            website: '',
            bio: '',
            linkedinUrl: '',
            facebookUrl: '',
            viberNumber: '',
            whatsappNumber: '',
            avatarUrl: user.photoURL.slice(0, LIMITS.AVATAR_MAX),
            bannerUrl: DEFAULT_CARD_BANNER_URL,
            bannerPosition: DEFAULT_BANNER_POSITION,
            bannerAnimation: DEFAULT_BANNER_ANIMATION,
            cardSlug: defaultSlug,
            cardTheme: 'classic-blue',
            accentColor: '#0054A6',
            cardPublished: true,
          };

      const sigRow = db
        .prepare(
          `SELECT full_name, job_title, department, contact_number, email, company, address
           FROM signature_profiles WHERE owner_id = ?`
        )
        .get(user.uid) as Record<string, unknown> | undefined;

      const signatureProfile = sigRow
        ? {
            fullName: String(sigRow.full_name ?? ''),
            jobTitle: String(sigRow.job_title ?? ''),
            department: String(sigRow.department ?? ''),
            contactNumber: String(sigRow.contact_number ?? ''),
            email: String(sigRow.email ?? ''),
            company: String(sigRow.company ?? ''),
            address: String(sigRow.address ?? ''),
          }
        : {
            fullName: employeeProfile.fullName,
            jobTitle: employeeProfile.jobTitle,
            department: employeeProfile.department,
            contactNumber: employeeProfile.mobilePhone || employeeProfile.workPhone,
            email: employeeProfile.email,
            company: employeeProfile.company,
            address: employeeProfile.officeLocation,
          };

      const qrRows = db
        .prepare(
          `SELECT id, label, type, payload, fg_color, bg_color, include_logo, created_at
           FROM qr_presets WHERE owner_id = ? ORDER BY created_at DESC LIMIT 15`
        )
        .all(user.uid) as Array<Record<string, unknown>>;

      const qrHistory = qrRows.map((r) => ({
        id: String(r.id),
        label: String(r.label),
        type: String(r.type),
        payload: String(r.payload),
        fgColor: String(r.fg_color),
        bgColor: String(r.bg_color),
        includeLogo: Boolean(r.include_logo),
        createdAt: String(r.created_at),
      }));

      const linkRows = db
        .prepare(
          `SELECT id, title, original_url, short_url, slug, provider, clicks, is_active, created_at
           FROM short_links WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100`
        )
        .all(user.uid) as Array<Record<string, unknown>>;

      const shortLinks = linkRows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        originalUrl: String(r.original_url),
        shortUrl: String(r.short_url),
        slug: String(r.slug),
        provider: String(r.provider),
        clicks: Number(r.clicks) || 0,
        isActive: r.is_active !== 0,
        createdAt: String(r.created_at),
      }));

      const actRows = db
        .prepare(
          `SELECT id, tool, action, detail, created_at
           FROM activity_entries WHERE owner_id = ? ORDER BY created_at DESC LIMIT 20`
        )
        .all(user.uid) as Array<Record<string, unknown>>;

      const activity = actRows.map((r) => ({
        id: String(r.id),
        tool: String(r.tool),
        action: String(r.action),
        detail: String(r.detail),
        timestamp: String(r.created_at),
      }));

      res.json({
        metrics,
        qrHistory,
        shortLinks,
        signatureProfile,
        employeeProfile,
        activity,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load workspace.',
      });
    }
  });

  // POST /api/workspace/qr-presets
  router.post('/qr-presets', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const id = sanitizeId(body.id, 'qr');
      const label = strField(body.label, LIMITS.LABEL_MAX) || 'Saved QR';
      const type =
        typeof body.type === 'string' && VALID_QR_TYPES.has(body.type) ? body.type : 'url';
      const payload = strField(body.payload, LIMITS.PAYLOAD_MAX) || 'https://example.com';
      const fgColor = sanitizeHexColor(body.fgColor, '#0054A6');
      const bgColor = sanitizeHexColor(body.bgColor, '#FFFFFF');
      const includeLogo = body.includeLogo ? 1 : 0;
      const createdAt =
        typeof body.createdAt === 'string' && body.createdAt.trim()
          ? body.createdAt.trim()
          : new Date().toISOString();

      getDb()
        .prepare(
          `INSERT INTO qr_presets (id, owner_id, label, type, payload, fg_color, bg_color, include_logo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(owner_id, id) DO UPDATE SET
             label = excluded.label,
             type = excluded.type,
             payload = excluded.payload,
             fg_color = excluded.fg_color,
             bg_color = excluded.bg_color,
             include_logo = excluded.include_logo`
        )
        .run(id, user.uid, label, type, payload, fgColor, bgColor, includeLogo, createdAt);

      res.json({
        id,
        label,
        type,
        payload,
        fgColor,
        bgColor,
        includeLogo: Boolean(includeLogo),
        createdAt,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save QR preset.',
      });
    }
  });

  // DELETE /api/workspace/qr-presets/:id
  router.delete('/qr-presets/:id', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = sanitizeId(rawId, 'qr');
    getDb().prepare('DELETE FROM qr_presets WHERE owner_id = ? AND id = ?').run(user.uid, id);
    res.json({ deleted: true });
  });

  // GET /api/workspace/short-urls/check?slug=...
  router.get('/short-urls/check', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const rawSlug = typeof req.query.slug === 'string' ? req.query.slug : '';
    const normalizedSlug = sanitizeCardSlug(rawSlug, '');
    if (!SLUG_SAFE_REGEX.test(normalizedSlug)) {
      res.json({ available: false, ownedByMe: false, normalizedSlug });
      return;
    }

    const row = getDb()
      .prepare('SELECT owner_id FROM public_short_urls WHERE id = ?')
      .get(normalizedSlug) as { owner_id: string } | undefined;

    if (!row) {
      res.json({ available: true, ownedByMe: false, normalizedSlug });
      return;
    }
    const ownedByMe = row.owner_id === user.uid;
    res.json({ available: ownedByMe, ownedByMe, normalizedSlug });
  });

  // POST /api/workspace/short-urls
  router.post('/short-urls', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const autoSlug = generateRandomShortSlug(6);
      const rawSlug = typeof body.slug === 'string' && body.slug.trim() ? body.slug : autoSlug;
      const candidateSlug = sanitizeCardSlug(rawSlug, autoSlug);

      if (!SLUG_SAFE_REGEX.test(candidateSlug)) {
        res.status(400).json({
          error: 'Custom slug must be 3 to 64 lowercase letters, numbers, or hyphens.',
        });
        return;
      }

      const trimmedUrl = strField(body.originalUrl, LIMITS.URL_MAX);
      if (!/^https?:\/\//i.test(trimmedUrl)) {
        res.status(400).json({ error: 'Destination URL must start with http:// or https://.' });
        return;
      }

      const cleanTitle = strField(body.title, LIMITS.LABEL_MAX) || 'Short Link';
      const db = getDb();
      const existing = db
        .prepare('SELECT owner_id FROM public_short_urls WHERE id = ?')
        .get(candidateSlug) as { owner_id: string } | undefined;

      if (existing && existing.owner_id !== user.uid) {
        res.status(409).json({
          code: 'SLUG_CONFLICT',
          error: `The custom slug "${candidateSlug}" is already taken. Please pick a different slug.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO public_short_urls (id, owner_id, original_url, title, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           original_url = excluded.original_url,
           title = excluded.title,
           is_active = 1,
           updated_at = excluded.updated_at`
      ).run(candidateSlug, user.uid, trimmedUrl, cleanTitle, nowIso, nowIso);

      res.json({ slug: candidateSlug });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to create short URL.',
      });
    }
  });

  // POST /api/workspace/short-links
  router.post('/short-links', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const id = sanitizeId(body.id, 'lnk');
      const title = strField(body.title, LIMITS.LABEL_MAX) || 'Shortened Link';
      const originalUrl = strField(body.originalUrl, LIMITS.URL_MAX);
      const shortUrl = strField(body.shortUrl, LIMITS.URL_MAX);
      const slug = (strField(body.slug, LIMITS.SLUG_MAX) || 'link').toLowerCase();
      const provider =
        typeof body.provider === 'string' && VALID_SHORTENER_PROVIDERS.has(body.provider)
          ? body.provider
          : 'native';
      const clicks = Math.max(0, Math.floor(Number(body.clicks) || 0));
      const isActive = body.isActive !== false ? 1 : 0;
      const createdAt =
        typeof body.createdAt === 'string' && body.createdAt.trim()
          ? body.createdAt.trim()
          : new Date().toISOString();
      const updatedAt = new Date().toISOString();

      getDb()
        .prepare(
          `INSERT INTO short_links (
             id, owner_id, title, original_url, short_url, slug, provider, clicks, is_active, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(owner_id, id) DO UPDATE SET
             title = excluded.title,
             original_url = excluded.original_url,
             short_url = excluded.short_url,
             slug = excluded.slug,
             provider = excluded.provider,
             is_active = excluded.is_active,
             updated_at = excluded.updated_at`
        )
        .run(id, user.uid, title, originalUrl, shortUrl, slug, provider, clicks, isActive, createdAt, updatedAt);

      res.json({
        id,
        title,
        originalUrl,
        shortUrl,
        slug,
        provider,
        clicks,
        isActive: Boolean(isActive),
        createdAt,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save short link.',
      });
    }
  });

  // PATCH /api/workspace/short-links/:id
  router.patch('/short-links/:id', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    try {
      const user = req.authUser!;
      const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const id = sanitizeId(rawId, 'lnk');
      const body = (req.body || {}) as Record<string, unknown>;

      const trimmedUrl = strField(body.originalUrl, LIMITS.URL_MAX);
      if (!/^https?:\/\//i.test(trimmedUrl)) {
        res.status(400).json({ error: 'Destination URL must start with http:// or https://.' });
        return;
      }

      const cleanTitle = strField(body.title, LIMITS.LABEL_MAX) || 'Short Link';
      const nextActive = Boolean(body.isActive);
      const nowIso = new Date().toISOString();

      const existing = db
        .prepare('SELECT slug, provider FROM short_links WHERE owner_id = ? AND id = ?')
        .get(user.uid, id) as { slug: string; provider: string } | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Short link not found.' });
        return;
      }

      db.exec('BEGIN');
      db.prepare(
        `UPDATE short_links
         SET title = ?, original_url = ?, is_active = ?, updated_at = ?
         WHERE owner_id = ? AND id = ?`
      ).run(cleanTitle, trimmedUrl, nextActive ? 1 : 0, nowIso, user.uid, id);

      if (existing.provider === 'native' && SLUG_SAFE_REGEX.test(existing.slug)) {
        db.prepare(
          `UPDATE public_short_urls
           SET title = ?, original_url = ?, is_active = ?, updated_at = ?
           WHERE id = ? AND owner_id = ?`
        ).run(cleanTitle, trimmedUrl, nextActive ? 1 : 0, nowIso, existing.slug, user.uid);
      }
      db.exec('COMMIT');

      res.json({
        title: cleanTitle,
        originalUrl: trimmedUrl,
        isActive: nextActive,
      });
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to update short link.',
      });
    }
  });

  // POST /api/workspace/short-links/:id/click
  router.post('/short-links/:id/click', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = sanitizeId(rawId, 'lnk');
    getDb()
      .prepare(
        'UPDATE short_links SET clicks = clicks + 1, updated_at = ? WHERE owner_id = ? AND id = ?'
      )
      .run(new Date().toISOString(), user.uid, id);
    res.json({ ok: true });
  });

  // DELETE /api/workspace/short-links/:id
  router.delete('/short-links/:id', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    try {
      const user = req.authUser!;
      const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const id = sanitizeId(rawId, 'lnk');

      const existing = db
        .prepare('SELECT slug, provider FROM short_links WHERE owner_id = ? AND id = ?')
        .get(user.uid, id) as { slug: string; provider: string } | undefined;

      db.exec('BEGIN');
      db.prepare('DELETE FROM short_links WHERE owner_id = ? AND id = ?').run(user.uid, id);
      if (existing && existing.provider === 'native' && SLUG_SAFE_REGEX.test(existing.slug)) {
        db.prepare('DELETE FROM public_short_urls WHERE id = ? AND owner_id = ?').run(
          existing.slug,
          user.uid
        );
      }
      db.exec('COMMIT');
      res.json({ deleted: true });
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to delete short link.',
      });
    }
  });

  // PUT /api/workspace/signature
  router.put('/signature', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const normalized = {
        fullName: strField(body.fullName, LIMITS.DISPLAY_NAME_MAX),
        jobTitle: strField(body.jobTitle, LIMITS.DISPLAY_NAME_MAX),
        department: strField(body.department, LIMITS.DISPLAY_NAME_MAX),
        contactNumber: strField(body.contactNumber, LIMITS.CONTACT_MAX),
        email: strField(body.email, LIMITS.EMAIL_MAX),
        company: strField(body.company, LIMITS.COMPANY_MAX),
        address: strField(body.address, LIMITS.ADDRESS_MAX),
      };
      const nowIso = new Date().toISOString();

      getDb()
        .prepare(
          `INSERT INTO signature_profiles (
             owner_id, full_name, job_title, department, contact_number, email, company, address, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(owner_id) DO UPDATE SET
             full_name = excluded.full_name,
             job_title = excluded.job_title,
             department = excluded.department,
             contact_number = excluded.contact_number,
             email = excluded.email,
             company = excluded.company,
             address = excluded.address,
             updated_at = excluded.updated_at`
        )
        .run(
          user.uid,
          normalized.fullName,
          normalized.jobTitle,
          normalized.department,
          normalized.contactNumber,
          normalized.email,
          normalized.company,
          normalized.address,
          nowIso
        );

      res.json(normalized);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save signature profile.',
      });
    }
  });

  // PUT /api/workspace/profile
  router.put('/profile', (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as {
        profile?: Record<string, unknown>;
        previousSlug?: unknown;
      };
      const p = (body.profile || {}) as Record<string, unknown>;
      const previousSlug =
        typeof body.previousSlug === 'string' ? body.previousSlug.trim().toLowerCase() : undefined;

      const cardTheme =
        typeof p.cardTheme === 'string' && VALID_CARD_THEMES.has(p.cardTheme)
          ? p.cardTheme
          : 'classic-blue';

      const fullName = strField(p.fullName, LIMITS.DISPLAY_NAME_MAX);
      const email = strField(p.email, LIMITS.EMAIL_MAX);
      const safeSlug = sanitizeCardSlug(
        strField(p.cardSlug, LIMITS.SLUG_MAX) || fullName || email,
        `user-${user.uid.slice(0, 6).toLowerCase()}`
      );

      if (!SLUG_SAFE_REGEX.test(safeSlug)) {
        res.status(400).json({
          error: 'Card slug must be 3 to 64 lowercase letters, numbers, or hyphens.',
        });
        return;
      }

      const existingCard = db
        .prepare('SELECT owner_id FROM public_cards WHERE id = ?')
        .get(safeSlug) as { owner_id: string } | undefined;

      if (existingCard && existingCard.owner_id !== user.uid) {
        res.status(409).json({
          code: 'SLUG_CONFLICT',
          error: `The custom link "${safeSlug}" is already claimed by another user. Please choose a different slug.`,
        });
        return;
      }

      const normalized = {
        fullName,
        jobTitle: strField(p.jobTitle, LIMITS.DISPLAY_NAME_MAX),
        department: strField(p.department, LIMITS.DISPLAY_NAME_MAX),
        company: strField(p.company, LIMITS.COMPANY_MAX),
        officeLocation: strField(p.officeLocation, LIMITS.ADDRESS_MAX),
        email,
        mobilePhone: strField(p.mobilePhone, LIMITS.CONTACT_MAX),
        workPhone: strField(p.workPhone, LIMITS.CONTACT_MAX),
        website: strField(p.website, LIMITS.WEBSITE_MAX),
        bio: strField(p.bio, LIMITS.BIO_MAX),
        linkedinUrl: strField(p.linkedinUrl, LIMITS.WEBSITE_MAX),
        facebookUrl: strField(p.facebookUrl, LIMITS.WEBSITE_MAX),
        viberNumber: strField(p.viberNumber, LIMITS.CONTACT_MAX),
        whatsappNumber: strField(p.whatsappNumber, LIMITS.CONTACT_MAX),
        avatarUrl: strField(p.avatarUrl, LIMITS.AVATAR_MAX),
        bannerUrl: strField(p.bannerUrl, LIMITS.BANNER_MAX) || DEFAULT_CARD_BANNER_URL,
        bannerPosition: normalizeBannerPosition(p.bannerPosition),
        bannerAnimation: normalizeBannerAnimation(p.bannerAnimation),
        cardSlug: safeSlug,
        cardTheme,
        accentColor: sanitizeHexColor(p.accentColor, themeDefaultAccent(cardTheme)),
        cardPublished: Boolean(p.cardPublished),
      };

      const nowIso = new Date().toISOString();

      db.exec('BEGIN');
      db.prepare(
        `INSERT INTO public_cards (
           id, owner_id, is_published, full_name, job_title, department, company,
           office_location, email, mobile_phone, work_phone, website, bio,
           linkedin_url, facebook_url, viber_number, whatsapp_number, avatar_url,
           banner_url, banner_position, banner_animation, card_theme, accent_color,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           is_published = excluded.is_published,
           full_name = excluded.full_name,
           job_title = excluded.job_title,
           department = excluded.department,
           company = excluded.company,
           office_location = excluded.office_location,
           email = excluded.email,
           mobile_phone = excluded.mobile_phone,
           work_phone = excluded.work_phone,
           website = excluded.website,
           bio = excluded.bio,
           linkedin_url = excluded.linkedin_url,
           facebook_url = excluded.facebook_url,
           viber_number = excluded.viber_number,
           whatsapp_number = excluded.whatsapp_number,
           avatar_url = excluded.avatar_url,
           banner_url = excluded.banner_url,
           banner_position = excluded.banner_position,
           banner_animation = excluded.banner_animation,
           card_theme = excluded.card_theme,
           accent_color = excluded.accent_color,
           updated_at = excluded.updated_at`
      ).run(
        normalized.cardSlug,
        user.uid,
        normalized.cardPublished ? 1 : 0,
        normalized.fullName,
        normalized.jobTitle,
        normalized.department,
        normalized.company,
        normalized.officeLocation,
        normalized.email,
        normalized.mobilePhone,
        normalized.workPhone,
        normalized.website,
        normalized.bio,
        normalized.linkedinUrl,
        normalized.facebookUrl,
        normalized.viberNumber,
        normalized.whatsappNumber,
        normalized.avatarUrl,
        normalized.bannerUrl,
        normalized.bannerPosition,
        normalized.bannerAnimation,
        normalized.cardTheme,
        normalized.accentColor,
        nowIso,
        nowIso
      );

      if (previousSlug && previousSlug !== normalized.cardSlug && SLUG_SAFE_REGEX.test(previousSlug)) {
        db.prepare('DELETE FROM public_cards WHERE id = ? AND owner_id = ?').run(
          previousSlug,
          user.uid
        );
      }

      db.prepare(
        `INSERT INTO employee_profiles (
           owner_id, full_name, job_title, department, company, office_location, email,
           mobile_phone, work_phone, website, bio, linkedin_url, facebook_url,
           viber_number, whatsapp_number, avatar_url, banner_url, banner_position,
           banner_animation, card_slug, card_theme, accent_color, card_published, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id) DO UPDATE SET
           full_name = excluded.full_name,
           job_title = excluded.job_title,
           department = excluded.department,
           company = excluded.company,
           office_location = excluded.office_location,
           email = excluded.email,
           mobile_phone = excluded.mobile_phone,
           work_phone = excluded.work_phone,
           website = excluded.website,
           bio = excluded.bio,
           linkedin_url = excluded.linkedin_url,
           facebook_url = excluded.facebook_url,
           viber_number = excluded.viber_number,
           whatsapp_number = excluded.whatsapp_number,
           avatar_url = excluded.avatar_url,
           banner_url = excluded.banner_url,
           banner_position = excluded.banner_position,
           banner_animation = excluded.banner_animation,
           card_slug = excluded.card_slug,
           card_theme = excluded.card_theme,
           accent_color = excluded.accent_color,
           card_published = excluded.card_published,
           updated_at = excluded.updated_at`
      ).run(
        user.uid,
        normalized.fullName,
        normalized.jobTitle,
        normalized.department,
        normalized.company,
        normalized.officeLocation,
        normalized.email,
        normalized.mobilePhone,
        normalized.workPhone,
        normalized.website,
        normalized.bio,
        normalized.linkedinUrl,
        normalized.facebookUrl,
        normalized.viberNumber,
        normalized.whatsappNumber,
        normalized.avatarUrl,
        normalized.bannerUrl,
        normalized.bannerPosition,
        normalized.bannerAnimation,
        normalized.cardSlug,
        normalized.cardTheme,
        normalized.accentColor,
        normalized.cardPublished ? 1 : 0,
        nowIso
      );

      db.prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE uid = ?').run(
        normalized.fullName || user.displayName,
        nowIso,
        user.uid
      );

      db.exec('COMMIT');

      res.json({
        ...normalized,
        updatedAt: nowIso,
      });
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save profile and digital card.',
      });
    }
  });

  // POST /api/workspace/metrics/increment
  router.post('/metrics/increment', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const metricKey = typeof req.body?.metricKey === 'string' ? req.body.metricKey : '';
      const column = METRIC_COLUMNS[metricKey];
      if (!column) {
        res.status(400).json({ error: 'Invalid metric key.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const db = getDb();
      db.prepare(
        `INSERT INTO suite_metrics (owner_id, qr_generated, links_shortened, signatures_created, logos_downloaded, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id) DO UPDATE SET
           ${column} = ${column} + 1,
           updated_at = excluded.updated_at`
      ).run(
        user.uid,
        metricKey === 'qrGenerated' ? 1 : 0,
        metricKey === 'linksShortened' ? 1 : 0,
        metricKey === 'signaturesCreated' ? 1 : 0,
        metricKey === 'logosDownloaded' ? 1 : 0,
        nowIso
      );

      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to update metric.',
      });
    }
  });

  // POST /api/workspace/activity
  router.post('/activity', (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const id = sanitizeId(`act-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, 'act');
      const tool =
        typeof body.tool === 'string' && VALID_ACTIVITY_TOOLS.has(body.tool) ? body.tool : 'qr';
      const action = strField(body.action, LIMITS.ACTION_MAX) || 'Workspace Action';
      const detail = strField(body.detail, LIMITS.DETAIL_MAX);
      const createdAt = new Date().toISOString();

      getDb()
        .prepare(
          `INSERT INTO activity_entries (id, owner_id, tool, action, detail, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(id, user.uid, tool, action, detail, createdAt);

      res.json({ id, tool, action, detail, timestamp: createdAt });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save activity entry.',
      });
    }
  });

  return router;
}

export function createPublicRouter(): Router {
  const router = express.Router();

  // Public short URL resolution (/api/public/short-urls/:slug)
  router.get('/short-urls/:slug', (req: Request, res: Response) => {
    const rawSlug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const cleanSlug = (rawSlug || '').trim().toLowerCase();
    if (!SLUG_SAFE_REGEX.test(cleanSlug)) {
      res.status(404).json({ error: 'Short URL not found.' });
      return;
    }

    const db = getDb();
    const row = db
      .prepare('SELECT owner_id, original_url, title, is_active FROM public_short_urls WHERE id = ?')
      .get(cleanSlug) as
      | { owner_id: string; original_url: string; title: string; is_active: number }
      | undefined;

    if (!row || !/^https?:\/\//i.test(row.original_url)) {
      res.status(404).json({ error: 'Short URL not found.' });
      return;
    }

    const isActive = row.is_active !== 0;
    if (isActive) {
      db.prepare(
        `UPDATE short_links SET clicks = clicks + 1, updated_at = ?
         WHERE owner_id = ? AND slug = ? AND provider = 'native'`
      ).run(new Date().toISOString(), row.owner_id, cleanSlug);
    }

    res.json({
      originalUrl: row.original_url,
      title: row.title || 'Short Link',
      isActive,
    });
  });

  // Public digital business card resolution (/api/public/cards/:slug)
  router.get('/cards/:slug', (req: Request, res: Response) => {
    const rawSlug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const cleanSlug = (rawSlug || '').trim().toLowerCase();
    if (!SLUG_SAFE_REGEX.test(cleanSlug)) {
      res.status(404).json({ error: 'Business card not found.' });
      return;
    }

    const row = getDb()
      .prepare(
        `SELECT id, owner_id, is_published, full_name, job_title, department, company,
                office_location, email, mobile_phone, work_phone, website, bio,
                linkedin_url, facebook_url, viber_number, whatsapp_number, avatar_url,
                banner_url, banner_position, banner_animation, card_theme, accent_color,
                created_at, updated_at
         FROM public_cards WHERE id = ?`
      )
      .get(cleanSlug) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Business card not found.' });
      return;
    }

    const isPublished = Boolean(row.is_published);
    if (!isPublished) {
      const caller = resolveAuthenticatedUser(req);
      if (!caller || caller.uid !== String(row.owner_id)) {
        res.status(404).json({ error: 'Business card not found.' });
        return;
      }
    }

    res.json({
      id: String(row.id),
      ownerId: String(row.owner_id),
      isPublished,
      fullName: String(row.full_name || ''),
      jobTitle: String(row.job_title || ''),
      department: String(row.department || ''),
      company: String(row.company || ''),
      officeLocation: String(row.office_location || ''),
      email: String(row.email || ''),
      mobilePhone: String(row.mobile_phone || ''),
      workPhone: String(row.work_phone || ''),
      website: String(row.website || ''),
      bio: String(row.bio || ''),
      linkedinUrl: String(row.linkedin_url || ''),
      facebookUrl: String(row.facebook_url || ''),
      viberNumber: String(row.viber_number || ''),
      whatsappNumber: String(row.whatsapp_number || ''),
      avatarUrl: String(row.avatar_url || ''),
      bannerUrl:
        typeof row.banner_url === 'string' && row.banner_url.trim()
          ? row.banner_url
          : DEFAULT_CARD_BANNER_URL,
      bannerPosition: normalizeBannerPosition(row.banner_position),
      bannerAnimation: normalizeBannerAnimation(row.banner_animation),
      cardTheme: VALID_CARD_THEMES.has(String(row.card_theme))
        ? String(row.card_theme)
        : 'classic-blue',
      accentColor: String(row.accent_color || '#0054A6'),
      createdAt: String(row.created_at || new Date().toISOString()),
      updatedAt: String(row.updated_at || new Date().toISOString()),
    });
  });

  return router;
}
