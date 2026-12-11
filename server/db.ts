import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

export function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
  }
  return path.resolve(process.cwd(), 'data', 'arjenplus.sqlite');
}

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = resolveDatabasePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      password_updated_at INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS totp_configs (
      uid TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
      enabled INTEGER NOT NULL DEFAULT 0,
      secret_mode TEXT NOT NULL,
      secret_payload TEXT NOT NULL,
      backup_code_hashes TEXT NOT NULL,
      enrolled_at TEXT NOT NULL,
      last_verified_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS qr_presets (
      id TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      label TEXT NOT NULL,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      fg_color TEXT NOT NULL,
      bg_color TEXT NOT NULL,
      include_logo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      PRIMARY KEY (owner_id, id)
    );

    CREATE INDEX IF NOT EXISTS idx_qr_presets_owner_created
      ON qr_presets (owner_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS short_links (
      id TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      title TEXT NOT NULL,
      original_url TEXT NOT NULL,
      short_url TEXT NOT NULL,
      slug TEXT NOT NULL,
      provider TEXT NOT NULL,
      clicks INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner_id, id)
    );

    CREATE INDEX IF NOT EXISTS idx_short_links_owner_created
      ON short_links (owner_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS public_short_urls (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      original_url TEXT NOT NULL,
      title TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS signature_profiles (
      owner_id TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      job_title TEXT NOT NULL,
      department TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      email TEXT NOT NULL,
      company TEXT NOT NULL,
      address TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employee_profiles (
      owner_id TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      job_title TEXT NOT NULL,
      department TEXT NOT NULL,
      company TEXT NOT NULL,
      office_location TEXT NOT NULL,
      email TEXT NOT NULL,
      mobile_phone TEXT NOT NULL,
      work_phone TEXT NOT NULL,
      website TEXT NOT NULL,
      bio TEXT NOT NULL,
      linkedin_url TEXT NOT NULL,
      facebook_url TEXT NOT NULL,
      viber_number TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      banner_url TEXT NOT NULL,
      banner_position TEXT NOT NULL,
      banner_animation TEXT NOT NULL,
      card_slug TEXT NOT NULL,
      card_theme TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      card_published INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_cards (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      is_published INTEGER NOT NULL DEFAULT 1,
      full_name TEXT NOT NULL,
      job_title TEXT NOT NULL,
      department TEXT NOT NULL,
      company TEXT NOT NULL,
      office_location TEXT NOT NULL,
      email TEXT NOT NULL,
      mobile_phone TEXT NOT NULL,
      work_phone TEXT NOT NULL,
      website TEXT NOT NULL,
      bio TEXT NOT NULL,
      linkedin_url TEXT NOT NULL,
      facebook_url TEXT NOT NULL,
      viber_number TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      banner_url TEXT NOT NULL,
      banner_position TEXT NOT NULL,
      banner_animation TEXT NOT NULL,
      card_theme TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suite_metrics (
      owner_id TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
      qr_generated INTEGER NOT NULL DEFAULT 0,
      links_shortened INTEGER NOT NULL DEFAULT 0,
      signatures_created INTEGER NOT NULL DEFAULT 0,
      logos_downloaded INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_entries (
      id TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
      tool TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (owner_id, id)
    );

    CREATE INDEX IF NOT EXISTS idx_activity_owner_created
      ON activity_entries (owner_id, created_at DESC);
  `);

  dbInstance = db;
  return db;
}
