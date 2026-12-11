<?php
declare(strict_types=1);

if (!defined('ARJEN_API_ENTRY')) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

function arjen_db_driver(): string
{
    $dbName = arjen_config('DB_NAME');
    $dbUser = arjen_config('DB_USER');
    return ($dbName !== '' && $dbUser !== '') ? 'mysql' : 'sqlite';
}

function arjen_get_pdo(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $driver = arjen_db_driver();
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    if ($driver === 'mysql') {
        $host = arjen_config('DB_HOST', '127.0.0.1');
        $port = arjen_config('DB_PORT', '3306');
        $dbName = arjen_config('DB_NAME');
        $dbUser = arjen_config('DB_USER');
        $dbPass = arjen_config('DB_PASS');
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $dbName);
        $pdo = new PDO($dsn, $dbUser, $dbPass, $options);
        arjen_ensure_mysql_schema($pdo);
    } else {
        $sqlitePath = arjen_config('DATABASE_PATH');
        if ($sqlitePath === '') {
            $sqlitePath = arjen_data_dir() . '/.ht_arjenplus.sqlite';
        }
        $parent = dirname($sqlitePath);
        if (!is_dir($parent)) {
            @mkdir($parent, 0750, true);
        }
        $pdo = new PDO('sqlite:' . $sqlitePath, null, null, $options);
        $pdo->exec('PRAGMA journal_mode = WAL;');
        $pdo->exec('PRAGMA foreign_keys = ON;');
        $pdo->exec('PRAGMA busy_timeout = 5000;');
        arjen_ensure_sqlite_schema($pdo);
    }

    return $pdo;
}

function arjen_ensure_sqlite_schema(PDO $pdo): void
{
    $pdo->exec("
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
            last_verified_step INTEGER DEFAULT NULL,
            enrolled_at TEXT NOT NULL,
            last_verified_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS rate_limits (
            rate_key TEXT PRIMARY KEY,
            attempts INTEGER NOT NULL DEFAULT 0,
            locked_until INTEGER NOT NULL DEFAULT 0,
            window_start INTEGER NOT NULL DEFAULT 0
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
        CREATE INDEX IF NOT EXISTS idx_qr_presets_owner_created ON qr_presets (owner_id, created_at DESC);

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
        CREATE INDEX IF NOT EXISTS idx_short_links_owner_created ON short_links (owner_id, created_at DESC);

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
        CREATE INDEX IF NOT EXISTS idx_activity_owner_created ON activity_entries (owner_id, created_at DESC);
    ");
}

function arjen_ensure_mysql_schema(PDO $pdo): void
{
    $statements = [
        "CREATE TABLE IF NOT EXISTS users (
            uid VARCHAR(128) PRIMARY KEY,
            email VARCHAR(254) NOT NULL UNIQUE,
            display_name VARCHAR(120) NOT NULL,
            photo_url VARCHAR(512) NOT NULL DEFAULT '',
            password_hash VARCHAR(255) NOT NULL,
            email_verified TINYINT(1) NOT NULL DEFAULT 0,
            password_updated_at BIGINT NOT NULL,
            created_at VARCHAR(64) NOT NULL,
            updated_at VARCHAR(64) NOT NULL,
            last_login_at VARCHAR(64) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS totp_configs (
            uid VARCHAR(128) PRIMARY KEY,
            enabled TINYINT(1) NOT NULL DEFAULT 0,
            secret_mode VARCHAR(32) NOT NULL,
            secret_payload TEXT NOT NULL,
            backup_code_hashes MEDIUMTEXT NOT NULL,
            last_verified_step BIGINT DEFAULT NULL,
            enrolled_at VARCHAR(64) NOT NULL,
            last_verified_at VARCHAR(64) NOT NULL,
            updated_at VARCHAR(64) NOT NULL,
            CONSTRAINT fk_totp_user FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS rate_limits (
            rate_key VARCHAR(191) PRIMARY KEY,
            attempts INT NOT NULL DEFAULT 0,
            locked_until BIGINT NOT NULL DEFAULT 0,
            window_start BIGINT NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS qr_presets (
            id VARCHAR(128) NOT NULL,
            owner_id VARCHAR(128) NOT NULL,
            label VARCHAR(120) NOT NULL,
            type VARCHAR(32) NOT NULL,
            payload TEXT NOT NULL,
            fg_color VARCHAR(16) NOT NULL,
            bg_color VARCHAR(16) NOT NULL,
            include_logo TINYINT(1) NOT NULL DEFAULT 0,
            created_at VARCHAR(64) NOT NULL,
            PRIMARY KEY (owner_id, id),
            KEY idx_qr_presets_owner_created (owner_id, created_at),
            CONSTRAINT fk_qr_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS short_links (
            id VARCHAR(128) NOT NULL,
            owner_id VARCHAR(128) NOT NULL,
            title VARCHAR(120) NOT NULL,
            original_url TEXT NOT NULL,
            short_url TEXT NOT NULL,
            slug VARCHAR(64) NOT NULL,
            provider VARCHAR(32) NOT NULL,
            clicks INT NOT NULL DEFAULT 0,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at VARCHAR(64) NOT NULL,
            updated_at VARCHAR(64) NOT NULL,
            PRIMARY KEY (owner_id, id),
            KEY idx_short_links_owner_created (owner_id, created_at),
            CONSTRAINT fk_links_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS public_short_urls (
            id VARCHAR(64) PRIMARY KEY,
            owner_id VARCHAR(128) NOT NULL,
            original_url TEXT NOT NULL,
            title VARCHAR(120) NOT NULL,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at VARCHAR(64) NOT NULL,
            updated_at VARCHAR(64) NOT NULL,
            CONSTRAINT fk_pub_short_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS signature_profiles (
            owner_id VARCHAR(128) PRIMARY KEY,
            full_name VARCHAR(120) NOT NULL,
            job_title VARCHAR(120) NOT NULL,
            department VARCHAR(120) NOT NULL,
            contact_number VARCHAR(64) NOT NULL,
            email VARCHAR(254) NOT NULL,
            company VARCHAR(160) NOT NULL,
            address VARCHAR(300) NOT NULL,
            updated_at VARCHAR(64) NOT NULL,
            CONSTRAINT fk_sig_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS employee_profiles (
            owner_id VARCHAR(128) PRIMARY KEY,
            full_name VARCHAR(120) NOT NULL,
            job_title VARCHAR(120) NOT NULL,
            department VARCHAR(120) NOT NULL,
            company VARCHAR(160) NOT NULL,
            office_location VARCHAR(300) NOT NULL,
            email VARCHAR(254) NOT NULL,
            mobile_phone VARCHAR(64) NOT NULL,
            work_phone VARCHAR(64) NOT NULL,
            website VARCHAR(512) NOT NULL,
            bio TEXT NOT NULL,
            linkedin_url VARCHAR(512) NOT NULL,
            facebook_url VARCHAR(512) NOT NULL,
            viber_number VARCHAR(64) NOT NULL,
            whatsapp_number VARCHAR(64) NOT NULL,
            avatar_url MEDIUMTEXT NOT NULL,
            banner_url MEDIUMTEXT NOT NULL,
            banner_position VARCHAR(32) NOT NULL,
            banner_animation VARCHAR(32) NOT NULL,
            card_slug VARCHAR(64) NOT NULL,
            card_theme VARCHAR(32) NOT NULL,
            accent_color VARCHAR(16) NOT NULL,
            card_published TINYINT(1) NOT NULL DEFAULT 1,
            updated_at VARCHAR(64) NOT NULL,
            CONSTRAINT fk_emp_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS public_cards (
            id VARCHAR(64) PRIMARY KEY,
            owner_id VARCHAR(128) NOT NULL,
            is_published TINYINT(1) NOT NULL DEFAULT 1,
            full_name VARCHAR(120) NOT NULL,
            job_title VARCHAR(120) NOT NULL,
            department VARCHAR(120) NOT NULL,
            company VARCHAR(160) NOT NULL,
            office_location VARCHAR(300) NOT NULL,
            email VARCHAR(254) NOT NULL,
            mobile_phone VARCHAR(64) NOT NULL,
            work_phone VARCHAR(64) NOT NULL,
            website VARCHAR(512) NOT NULL,
            bio TEXT NOT NULL,
            linkedin_url VARCHAR(512) NOT NULL,
            facebook_url VARCHAR(512) NOT NULL,
            viber_number VARCHAR(64) NOT NULL,
            whatsapp_number VARCHAR(64) NOT NULL,
            avatar_url MEDIUMTEXT NOT NULL,
            banner_url MEDIUMTEXT NOT NULL,
            banner_position VARCHAR(32) NOT NULL,
            banner_animation VARCHAR(32) NOT NULL,
            card_theme VARCHAR(32) NOT NULL,
            accent_color VARCHAR(16) NOT NULL,
            created_at VARCHAR(64) NOT NULL,
            updated_at VARCHAR(64) NOT NULL,
            CONSTRAINT fk_card_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS suite_metrics (
            owner_id VARCHAR(128) PRIMARY KEY,
            qr_generated INT NOT NULL DEFAULT 0,
            links_shortened INT NOT NULL DEFAULT 0,
            signatures_created INT NOT NULL DEFAULT 0,
            logos_downloaded INT NOT NULL DEFAULT 0,
            updated_at VARCHAR(64) NOT NULL,
            CONSTRAINT fk_metrics_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS activity_entries (
            id VARCHAR(128) NOT NULL,
            owner_id VARCHAR(128) NOT NULL,
            tool VARCHAR(32) NOT NULL,
            action VARCHAR(160) NOT NULL,
            detail VARCHAR(240) NOT NULL,
            created_at VARCHAR(64) NOT NULL,
            PRIMARY KEY (owner_id, id),
            KEY idx_activity_owner_created (owner_id, created_at),
            CONSTRAINT fk_act_user FOREIGN KEY (owner_id) REFERENCES users(uid) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ];

    foreach ($statements as $sql) {
        $pdo->exec($sql);
    }
}
