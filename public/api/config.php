<?php
declare(strict_types=1);

if (!defined('ARJEN_API_ENTRY')) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

/**
 * Loads configuration from optional api/config.local.php, .env file, or server environment.
 * For Hostinger Shared Premium MySQL, set DB_HOST, DB_NAME, DB_USER, and DB_PASS in
 * api/config.local.php (or .env). If left blank, ArJen Plus automatically uses local SQLite PDO.
 */
function arjen_load_env_map(): array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }

    $map = [];

    // 1. Optional .env in public_html or one level above public_html
    $envCandidates = [
        dirname(__DIR__) . '/.env',
        dirname(__DIR__, 2) . '/.env',
        __DIR__ . '/.env',
    ];
    foreach ($envCandidates as $envPath) {
        if (is_file($envPath) && is_readable($envPath)) {
            $lines = @file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if (is_array($lines)) {
                foreach ($lines as $line) {
                    $trimmed = trim($line);
                    if ($trimmed === '' || $trimmed[0] === '#') {
                        continue;
                    }
                    $eqPos = strpos($trimmed, '=');
                    if ($eqPos === false) {
                        continue;
                    }
                    $k = trim(substr($trimmed, 0, $eqPos));
                    $v = trim(substr($trimmed, $eqPos + 1));
                    if (
                        strlen($v) >= 2 &&
                        (($v[0] === '"' && $v[strlen($v) - 1] === '"') ||
                            ($v[0] === "'" && $v[strlen($v) - 1] === "'"))
                    ) {
                        $v = substr($v, 1, -1);
                    }
                    if ($k !== '' && !isset($map[$k])) {
                        $map[$k] = $v;
                    }
                }
            }
        }
    }

    // 2. Optional api/config.local.php returning an associative array
    $localCfgPath = __DIR__ . '/config.local.php';
    if (is_file($localCfgPath) && is_readable($localCfgPath)) {
        $localCfg = include $localCfgPath;
        if (is_array($localCfg)) {
            foreach ($localCfg as $k => $v) {
                if (is_string($k) && (is_string($v) || is_int($v))) {
                    $map[$k] = (string) $v;
                }
            }
        }
    }

    $cache = $map;
    return $cache;
}

function arjen_config(string $key, string $default = ''): string
{
    $envVal = getenv($key);
    if ($envVal !== false && trim($envVal) !== '') {
        return trim($envVal);
    }
    if (isset($_ENV[$key]) && is_string($_ENV[$key]) && trim($_ENV[$key]) !== '') {
        return trim($_ENV[$key]);
    }
    $map = arjen_load_env_map();
    if (isset($map[$key]) && trim($map[$key]) !== '') {
        return trim($map[$key]);
    }
    return $default;
}

function arjen_data_dir(): string
{
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    $htaccess = $dir . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents(
            $htaccess,
            "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order deny,allow\n  Deny from all\n</IfModule>\n"
        );
    }
    return $dir;
}

function arjen_signing_secret(): string
{
    static $secret = null;
    if ($secret !== null) {
        return $secret;
    }

    $configured = arjen_config('AUTH_SESSION_SECRET');
    if ($configured === '') {
        $configured = arjen_config('TOTP_ENCRYPTION_KEY');
    }
    if ($configured !== '') {
        $secret = $configured;
        return $secret;
    }

    $secretFile = arjen_data_dir() . '/.ht_session_secret';
    if (is_file($secretFile) && is_readable($secretFile)) {
        $stored = trim((string) @file_get_contents($secretFile));
        if (strlen($stored) >= 32) {
            $secret = $stored;
            return $secret;
        }
    }

    $generated = bin2hex(random_bytes(32));
    @file_put_contents($secretFile, $generated, LOCK_EX);
    @chmod($secretFile, 0600);
    $secret = $generated;
    return $secret;
}

function arjen_totp_encryption_key(): string
{
    return arjen_config('TOTP_ENCRYPTION_KEY', '');
}
