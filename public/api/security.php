<?php
declare(strict_types=1);

if (!defined('ARJEN_API_ENTRY')) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

const ARJEN_UID_SAFE_REGEX = '/^[a-zA-Z0-9_-]{1,128}$/';

function arjen_json_response(int $status, array $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function arjen_b64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function arjen_b64url_decode(string $data): string|false
{
    $padded = strtr($data, '-_', '+/');
    $rem = strlen($padded) % 4;
    if ($rem > 0) {
        $padded .= str_repeat('=', 4 - $rem);
    }
    return base64_decode($padded, true);
}

function arjen_sign_token(array $payload): string
{
    $json = json_encode($payload, JSON_UNESCAPED_SLASHES);
    $data = arjen_b64url_encode((string) $json);
    $sigRaw = hash_hmac('sha256', $data, arjen_signing_secret(), true);
    $sig = arjen_b64url_encode($sigRaw);
    return $data . '.' . $sig;
}

function arjen_verify_token(string $token, string $expectedType): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 2) {
        return null;
    }
    [$data, $sig] = $parts;
    $expectedSig = arjen_b64url_encode(
        hash_hmac('sha256', $data, arjen_signing_secret(), true)
    );
    if (!hash_equals($expectedSig, $sig)) {
        return null;
    }

    $decoded = arjen_b64url_decode($data);
    if ($decoded === false) {
        return null;
    }
    $parsed = json_decode($decoded, true);
    if (!is_array($parsed)) {
        return null;
    }

    $type = $parsed['type'] ?? '';
    $uid = $parsed['uid'] ?? '';
    $exp = $parsed['exp'] ?? 0;

    if (
        $type !== $expectedType ||
        !is_string($uid) ||
        !preg_match(ARJEN_UID_SAFE_REGEX, $uid) ||
        !is_int($exp) ||
        $exp <= time()
    ) {
        return null;
    }

    return $parsed;
}

function arjen_issue_auth_token(string $uid, int $passwordUpdatedAt, bool $twoFactorVerified): string
{
    return arjen_sign_token([
        'type' => 'auth-session',
        'uid' => $uid,
        'pwdAt' => $passwordUpdatedAt,
        'tfa' => $twoFactorVerified,
        'exp' => time() + 7 * 24 * 3600,
    ]);
}

function arjen_extract_bearer_token(): ?string
{
    $header = '';
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $header = (string) $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } elseif (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string) $k) === 'authorization' && is_string($v)) {
                    $header = $v;
                    break;
                }
            }
        }
    }

    if (stripos($header, 'Bearer ') !== 0) {
        return null;
    }
    $token = trim(substr($header, 7));
    return $token !== '' ? $token : null;
}

function arjen_resolve_authenticated_user(PDO $pdo): ?array
{
    $token = arjen_extract_bearer_token();
    if ($token === null) {
        return null;
    }

    $payload = arjen_verify_token($token, 'auth-session');
    if ($payload === null) {
        return null;
    }

    $stmt = $pdo->prepare(
        'SELECT uid, email, display_name, photo_url, password_hash, email_verified, password_updated_at
         FROM users WHERE uid = ?'
    );
    $stmt->execute([$payload['uid']]);
    $userRow = $stmt->fetch();
    if (!$userRow) {
        return null;
    }

    if (isset($payload['pwdAt']) && is_int($payload['pwdAt'])) {
        if ($payload['pwdAt'] < (int) $userRow['password_updated_at']) {
            return null;
        }
    }

    $totpStmt = $pdo->prepare('SELECT enabled FROM totp_configs WHERE uid = ?');
    $totpStmt->execute([$userRow['uid']]);
    $totpRow = $totpStmt->fetch();
    $totpEnabled = is_array($totpRow) && !empty($totpRow['enabled']);

    return [
        'uid' => (string) $userRow['uid'],
        'email' => (string) $userRow['email'],
        'displayName' => (string) $userRow['display_name'],
        'photoURL' => (string) ($userRow['photo_url'] ?? ''),
        'emailVerified' => !empty($userRow['email_verified']),
        'hasPassword' => ((string) $userRow['password_hash']) !== '',
        'passwordUpdatedAt' => (int) $userRow['password_updated_at'],
        'twoFactorVerified' => !$totpEnabled || !empty($payload['tfa']),
    ];
}

function arjen_require_auth(PDO $pdo): array
{
    $user = arjen_resolve_authenticated_user($pdo);
    if ($user === null) {
        arjen_json_response(401, ['error' => 'Authentication required. Please sign in again.']);
    }
    return $user;
}

function arjen_require_verified_workspace_auth(PDO $pdo): array
{
    $user = arjen_require_auth($pdo);
    if (empty($user['twoFactorVerified'])) {
        arjen_json_response(403, [
            'error' => 'Two-factor authentication verification is required before accessing your workspace.',
        ]);
    }
    return $user;
}

function arjen_client_ip(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    return substr((string) $ip, 0, 64);
}

function arjen_rate_limit_key(string $rawKey): string
{
    return hash('sha256', $rawKey);
}

function arjen_check_rate_limit(PDO $pdo, string $rawKey, int $maxAttempts, int $windowSec, int $lockSec): array
{
    $key = arjen_rate_limit_key($rawKey);
    $now = time();
    $stmt = $pdo->prepare('SELECT attempts, locked_until, window_start FROM rate_limits WHERE rate_key = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();

    if (!$row) {
        return ['allowed' => true, 'retryAfterSec' => 0];
    }

    $lockedUntil = (int) $row['locked_until'];
    $windowStart = (int) $row['window_start'];
    $attempts = (int) $row['attempts'];

    if ($lockedUntil > $now) {
        return ['allowed' => false, 'retryAfterSec' => $lockedUntil - $now];
    }

    if ($now - $windowStart > $windowSec) {
        $pdo->prepare('DELETE FROM rate_limits WHERE rate_key = ?')->execute([$key]);
        return ['allowed' => true, 'retryAfterSec' => 0];
    }

    if ($attempts >= $maxAttempts) {
        $newLock = $now + $lockSec;
        $pdo->prepare('UPDATE rate_limits SET locked_until = ? WHERE rate_key = ?')->execute([$newLock, $key]);
        return ['allowed' => false, 'retryAfterSec' => $lockSec];
    }

    return ['allowed' => true, 'retryAfterSec' => 0];
}

function arjen_record_rate_limit(PDO $pdo, string $rawKey, int $maxAttempts, int $windowSec, int $lockSec): void
{
    $key = arjen_rate_limit_key($rawKey);
    $now = time();
    $stmt = $pdo->prepare('SELECT attempts, locked_until, window_start FROM rate_limits WHERE rate_key = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();

    if (
        !$row ||
        ($now - (int) $row['window_start'] > $windowSec) ||
        ((int) $row['locked_until'] > 0 && (int) $row['locked_until'] <= $now)
    ) {
        if (arjen_db_driver() === 'mysql') {
            $pdo->prepare(
                'INSERT INTO rate_limits (rate_key, attempts, locked_until, window_start)
                 VALUES (?, 1, 0, ?)
                 ON DUPLICATE KEY UPDATE attempts = 1, locked_until = 0, window_start = VALUES(window_start)'
            )->execute([$key, $now]);
        } else {
            $pdo->prepare(
                'INSERT INTO rate_limits (rate_key, attempts, locked_until, window_start)
                 VALUES (?, 1, 0, ?)
                 ON CONFLICT(rate_key) DO UPDATE SET attempts = 1, locked_until = 0, window_start = excluded.window_start'
            )->execute([$key, $now]);
        }
        return;
    }

    $nextAttempts = ((int) $row['attempts']) + 1;
    $lockedUntil = $nextAttempts >= $maxAttempts ? ($now + $lockSec) : 0;
    $pdo->prepare('UPDATE rate_limits SET attempts = ?, locked_until = ? WHERE rate_key = ?')
        ->execute([$nextAttempts, $lockedUntil, $key]);
}

function arjen_clear_rate_limit(PDO $pdo, string $rawKey): void
{
    $pdo->prepare('DELETE FROM rate_limits WHERE rate_key = ?')->execute([arjen_rate_limit_key($rawKey)]);
}

function arjen_generate_uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
}

function arjen_iso_now(): string
{
    return gmdate('Y-m-d\TH:i:s\Z');
}
