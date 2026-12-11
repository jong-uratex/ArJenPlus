<?php
declare(strict_types=1);

if (!defined('ARJEN_API_ENTRY')) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

const ARJEN_BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ARJEN_RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function arjen_base32_encode(string $bytes): string
{
    $bits = 0;
    $value = 0;
    $output = '';
    $len = strlen($bytes);

    for ($i = 0; $i < $len; $i++) {
        $value = ($value << 8) | ord($bytes[$i]);
        $bits += 8;
        while ($bits >= 5) {
            $output .= ARJEN_BASE32_ALPHABET[($value >> ($bits - 5)) & 31];
            $bits -= 5;
        }
    }

    if ($bits > 0) {
        $output .= ARJEN_BASE32_ALPHABET[($value << (5 - $bits)) & 31];
    }
    return $output;
}

function arjen_base32_decode(string $input): string
{
    $clean = preg_replace('/[^A-Z2-7]/', '', strtoupper($input)) ?? '';
    $bits = 0;
    $value = 0;
    $out = '';
    $len = strlen($clean);

    for ($i = 0; $i < $len; $i++) {
        $idx = strpos(ARJEN_BASE32_ALPHABET, $clean[$i]);
        if ($idx === false) {
            continue;
        }
        $value = ($value << 5) | $idx;
        $bits += 5;
        if ($bits >= 8) {
            $out .= chr(($value >> ($bits - 8)) & 0xff);
            $bits -= 8;
        }
    }
    return $out;
}

function arjen_compute_hotp(string $secretBin, int $counter): string
{
    $counterBuf = pack('J', $counter);
    $hmac = hash_hmac('sha1', $counterBuf, $secretBin, true);
    $offset = ord($hmac[strlen($hmac) - 1]) & 0x0f;
    $binary =
        ((ord($hmac[$offset]) & 0x7f) << 24) |
        ((ord($hmac[$offset + 1]) & 0xff) << 16) |
        ((ord($hmac[$offset + 2]) & 0xff) << 8) |
        (ord($hmac[$offset + 3]) & 0xff);
    $otp = $binary % 1000000;
    return str_pad((string) $otp, 6, '0', STR_PAD_LEFT);
}

function arjen_verify_totp_code(string $secretBase32, string $code, int $window = 1): array
{
    if (!preg_match('/^\d{6}$/', $code)) {
        return ['valid' => false, 'matchedStep' => null];
    }
    $secretBin = arjen_base32_decode($secretBase32);
    if (strlen($secretBin) < 10) {
        return ['valid' => false, 'matchedStep' => null];
    }

    $currentStep = intdiv(time(), 30);
    for ($offset = -$window; $offset <= $window; $offset++) {
        $step = $currentStep + $offset;
        if ($step < 0) {
            continue;
        }
        $expected = arjen_compute_hotp($secretBin, $step);
        if (hash_equals($expected, $code)) {
            return ['valid' => true, 'matchedStep' => $step];
        }
    }
    return ['valid' => false, 'matchedStep' => null];
}

function arjen_totp_seal_secret(string $secretBase32): array
{
    $rawKey = arjen_totp_encryption_key();
    if ($rawKey === '' || !function_exists('openssl_encrypt')) {
        return ['secretMode' => 'plain', 'secretPayload' => $secretBase32];
    }
    $key = hash('sha256', $rawKey, true);
    $iv = random_bytes(12);
    $tag = '';
    $ciphertext = openssl_encrypt($secretBase32, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
    if ($ciphertext === false || $tag === '') {
        throw new RuntimeException('Unable to encrypt authenticator secret.');
    }
    return [
        'secretMode' => 'aes-256-gcm',
        'secretPayload' => arjen_b64url_encode($iv) . ':' . arjen_b64url_encode($tag) . ':' . arjen_b64url_encode($ciphertext),
    ];
}

function arjen_totp_unseal_secret(string $mode, string $payload): string
{
    if ($mode === 'plain') {
        return $payload;
    }
    if ($mode !== 'aes-256-gcm') {
        throw new RuntimeException('Unsupported TOTP secret format.');
    }
    $rawKey = arjen_totp_encryption_key();
    if ($rawKey === '' || !function_exists('openssl_decrypt')) {
        throw new RuntimeException('TOTP_ENCRYPTION_KEY is missing from server configuration.');
    }
    $parts = explode(':', $payload);
    if (count($parts) !== 3) {
        throw new RuntimeException('Corrupted encrypted authenticator secret.');
    }
    $iv = arjen_b64url_decode($parts[0]);
    $tag = arjen_b64url_decode($parts[1]);
    $ct = arjen_b64url_decode($parts[2]);
    if ($iv === false || $tag === false || $ct === false) {
        throw new RuntimeException('Corrupted encrypted authenticator secret.');
    }
    $key = hash('sha256', $rawKey, true);
    $plain = openssl_decrypt($ct, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
    if ($plain === false) {
        throw new RuntimeException('Unable to decrypt authenticator secret.');
    }
    return $plain;
}

function arjen_generate_backup_codes(int $count = 8): array
{
    $codes = [];
    $alphaLen = strlen(ARJEN_RECOVERY_ALPHABET);
    for ($i = 0; $i < $count; $i++) {
        $bytes = random_bytes(8);
        $chars = '';
        for ($j = 0; $j < 8; $j++) {
            $chars .= ARJEN_RECOVERY_ALPHABET[ord($bytes[$j]) % $alphaLen];
        }
        $codes[] = substr($chars, 0, 4) . '-' . substr($chars, 4, 4);
    }
    return $codes;
}

function arjen_normalize_recovery_code(string $code): string
{
    return preg_replace('/[^A-Z0-9]/', '', strtoupper($code)) ?? '';
}

function arjen_hash_backup_code(string $code): string
{
    return password_hash(arjen_normalize_recovery_code($code), PASSWORD_DEFAULT);
}

function arjen_verify_and_consume_backup_code(string $code, array $hashes): array
{
    $normalized = arjen_normalize_recovery_code($code);
    if (strlen($normalized) !== 8) {
        return ['matched' => false, 'remainingHashes' => $hashes];
    }

    $matchedIdx = -1;
    foreach ($hashes as $idx => $hash) {
        if (is_string($hash) && password_verify($normalized, $hash)) {
            $matchedIdx = $idx;
            break;
        }
    }
    if ($matchedIdx === -1) {
        return ['matched' => false, 'remainingHashes' => $hashes];
    }

    $remaining = [];
    foreach ($hashes as $idx => $hash) {
        if ($idx !== $matchedIdx) {
            $remaining[] = $hash;
        }
    }
    return ['matched' => true, 'remainingHashes' => $remaining];
}

function arjen_load_totp_row(PDO $pdo, string $uid): ?array
{
    $stmt = $pdo->prepare(
        'SELECT uid, enabled, secret_mode, secret_payload, backup_code_hashes, last_verified_step, enrolled_at, last_verified_at
         FROM totp_configs WHERE uid = ?'
    );
    $stmt->execute([$uid]);
    $row = $stmt->fetch();
    if (!$row || empty($row['secret_payload'])) {
        return null;
    }

    $hashes = json_decode((string) $row['backup_code_hashes'], true);
    if (!is_array($hashes)) {
        $hashes = [];
    }

    return [
        'enabled' => !empty($row['enabled']),
        'secretMode' => (string) $row['secret_mode'],
        'secretPayload' => (string) $row['secret_payload'],
        'backupCodeHashes' => array_values(array_filter($hashes, 'is_string')),
        'lastVerifiedStep' => $row['last_verified_step'] !== null ? (int) $row['last_verified_step'] : null,
        'enrolledAt' => (string) $row['enrolled_at'],
        'lastVerifiedAt' => (string) $row['last_verified_at'],
    ];
}

function arjen_handle_totp_route(PDO $pdo, string $method, string $subPath, array $body): void
{
    header('Cache-Control: no-store');

    if ($method !== 'POST') {
        arjen_json_response(405, ['error' => 'Method not allowed.']);
    }

    // POST /api/auth/totp/status
    if ($subPath === '/status') {
        $user = arjen_require_auth($pdo);
        arjen_json_response(200, arjen_get_totp_status_summary($pdo, $user['uid']));
    }

    // POST /api/auth/totp/setup
    if ($subPath === '/setup') {
        $user = arjen_require_verified_workspace_auth($pdo);
        $secret = arjen_base32_encode(random_bytes(20));
        $label = $user['email'] !== '' ? $user['email'] : $user['uid'];
        $otpauthUrl = sprintf(
            'otpauth://totp/ArJen%%20Plus:%s?secret=%s&issuer=ArJen%%20Plus&algorithm=SHA1&digits=6&period=30',
            rawurlencode($label),
            $secret
        );

        $setupToken = arjen_sign_token([
            'type' => 'totp-setup',
            'uid' => $user['uid'],
            'secret' => $secret,
            'exp' => time() + 600,
        ]);

        arjen_json_response(200, [
            'otpauthUrl' => $otpauthUrl,
            'manualKey' => $secret,
            'setupToken' => $setupToken,
            'serverEncrypted' => arjen_totp_encryption_key() !== '',
        ]);
    }

    // POST /api/auth/totp/confirm
    if ($subPath === '/confirm') {
        $user = arjen_require_verified_workspace_auth($pdo);
        $setupToken = $body['setupToken'] ?? null;
        $code = $body['code'] ?? null;

        if (!is_string($setupToken) || !is_string($code)) {
            arjen_json_response(400, ['error' => 'Setup token and 6-digit code are required.']);
        }

        $verifiedSetup = arjen_verify_token($setupToken, 'totp-setup');
        if (!$verifiedSetup || ($verifiedSetup['uid'] ?? '') !== $user['uid'] || empty($verifiedSetup['secret'])) {
            arjen_json_response(400, ['error' => 'Authenticator setup expired. Please generate a new QR code.']);
        }

        $totpCheck = arjen_verify_totp_code((string) $verifiedSetup['secret'], trim($code), 1);
        if (!$totpCheck['valid'] || $totpCheck['matchedStep'] === null) {
            arjen_json_response(400, ['error' => 'Invalid 6-digit code. Check your authenticator app and try again.']);
        }

        arjen_clear_rate_limit($pdo, 'totp:' . $user['uid']);
        $backupCodes = arjen_generate_backup_codes(8);
        $backupCodeHashes = array_map('arjen_hash_backup_code', $backupCodes);
        $sealed = arjen_totp_seal_secret((string) $verifiedSetup['secret']);
        $nowIso = arjen_iso_now();

        $hashesJson = json_encode($backupCodeHashes);
        if (arjen_db_driver() === 'mysql') {
            $pdo->prepare(
                'INSERT INTO totp_configs (
                    uid, enabled, secret_mode, secret_payload, backup_code_hashes,
                    last_verified_step, enrolled_at, last_verified_at, updated_at
                ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    enabled = 1,
                    secret_mode = VALUES(secret_mode),
                    secret_payload = VALUES(secret_payload),
                    backup_code_hashes = VALUES(backup_code_hashes),
                    last_verified_step = VALUES(last_verified_step),
                    enrolled_at = VALUES(enrolled_at),
                    last_verified_at = VALUES(last_verified_at),
                    updated_at = VALUES(updated_at)'
            )->execute([
                $user['uid'],
                $sealed['secretMode'],
                $sealed['secretPayload'],
                $hashesJson,
                $totpCheck['matchedStep'],
                $nowIso,
                $nowIso,
                $nowIso,
            ]);
        } else {
            $pdo->prepare(
                'INSERT INTO totp_configs (
                    uid, enabled, secret_mode, secret_payload, backup_code_hashes,
                    last_verified_step, enrolled_at, last_verified_at, updated_at
                ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(uid) DO UPDATE SET
                    enabled = 1,
                    secret_mode = excluded.secret_mode,
                    secret_payload = excluded.secret_payload,
                    backup_code_hashes = excluded.backup_code_hashes,
                    last_verified_step = excluded.last_verified_step,
                    enrolled_at = excluded.enrolled_at,
                    last_verified_at = excluded.last_verified_at,
                    updated_at = excluded.updated_at'
            )->execute([
                $user['uid'],
                $sealed['secretMode'],
                $sealed['secretPayload'],
                $hashesJson,
                $totpCheck['matchedStep'],
                $nowIso,
                $nowIso,
                $nowIso,
            ]);
        }

        $sessionToken = arjen_sign_token([
            'type' => '2fa-session',
            'uid' => $user['uid'],
            'exp' => time() + 12 * 3600,
        ]);
        $authToken = arjen_issue_auth_token($user['uid'], (int) $user['passwordUpdatedAt'], true);

        arjen_json_response(200, [
            'verified' => true,
            'sessionToken' => $sessionToken,
            'authToken' => $authToken,
            'backupCodes' => $backupCodes,
            'status' => [
                'enabled' => true,
                'backupCodesRemaining' => count($backupCodeHashes),
                'serverEncrypted' => $sealed['secretMode'] === 'aes-256-gcm',
                'enrolledAt' => $nowIso,
                'lastVerifiedAt' => $nowIso,
            ],
        ]);
    }

    // POST /api/auth/totp/verify
    if ($subPath === '/verify') {
        $user = arjen_require_auth($pdo);
        $rateKey = 'totp:' . $user['uid'];
        $rate = arjen_check_rate_limit($pdo, $rateKey, 5, 600, 300);
        if (!$rate['allowed']) {
            arjen_json_response(429, [
                'error' => 'Too many failed codes. Please wait ' . $rate['retryAfterSec'] . ' seconds before retrying.',
            ]);
        }

        $code = $body['code'] ?? null;
        if (!is_string($code)) {
            arjen_json_response(400, ['error' => 'Verification code is required.']);
        }
        $trimmed = trim($code);

        $stored = arjen_load_totp_row($pdo, $user['uid']);
        if (!$stored || !$stored['enabled']) {
            arjen_json_response(404, ['error' => 'Authenticator is not enabled for this account.']);
        }

        $nowIso = arjen_iso_now();

        if (preg_match('/^\d{6}$/', $trimmed)) {
            $secret = arjen_totp_unseal_secret($stored['secretMode'], $stored['secretPayload']);
            $check = arjen_verify_totp_code($secret, $trimmed, 1);
            if (!$check['valid'] || $check['matchedStep'] === null) {
                arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
                arjen_json_response(401, ['error' => 'Invalid 6-digit authenticator code.']);
            }
            if ($stored['lastVerifiedStep'] !== null && $check['matchedStep'] <= $stored['lastVerifiedStep']) {
                arjen_json_response(409, [
                    'error' => 'This 6-digit code was already used. Wait for the next code in your authenticator app.',
                ]);
            }

            arjen_clear_rate_limit($pdo, $rateKey);
            $pdo->prepare(
                'UPDATE totp_configs SET last_verified_step = ?, last_verified_at = ?, updated_at = ? WHERE uid = ?'
            )->execute([$check['matchedStep'], $nowIso, $nowIso, $user['uid']]);

            $sessionToken = arjen_sign_token([
                'type' => '2fa-session',
                'uid' => $user['uid'],
                'exp' => time() + 12 * 3600,
            ]);
            $authToken = arjen_issue_auth_token($user['uid'], (int) $user['passwordUpdatedAt'], true);

            arjen_json_response(200, [
                'verified' => true,
                'method' => 'totp',
                'sessionToken' => $sessionToken,
                'authToken' => $authToken,
                'backupCodesRemaining' => count($stored['backupCodeHashes']),
            ]);
        }

        if (preg_match('/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i', $trimmed)) {
            $recovery = arjen_verify_and_consume_backup_code($trimmed, $stored['backupCodeHashes']);
            if (!$recovery['matched']) {
                arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
                arjen_json_response(401, ['error' => 'Invalid or already used backup recovery code.']);
            }

            arjen_clear_rate_limit($pdo, $rateKey);
            $pdo->prepare(
                'UPDATE totp_configs SET backup_code_hashes = ?, last_verified_at = ?, updated_at = ? WHERE uid = ?'
            )->execute([json_encode($recovery['remainingHashes']), $nowIso, $nowIso, $user['uid']]);

            $sessionToken = arjen_sign_token([
                'type' => '2fa-session',
                'uid' => $user['uid'],
                'exp' => time() + 12 * 3600,
            ]);
            $authToken = arjen_issue_auth_token($user['uid'], (int) $user['passwordUpdatedAt'], true);

            arjen_json_response(200, [
                'verified' => true,
                'method' => 'recovery',
                'sessionToken' => $sessionToken,
                'authToken' => $authToken,
                'backupCodesRemaining' => count($recovery['remainingHashes']),
            ]);
        }

        arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
        arjen_json_response(400, [
            'error' => 'Enter a 6-digit authenticator code or an 8-character backup recovery code.',
        ]);
    }

    // POST /api/auth/totp/regenerate-backups
    if ($subPath === '/regenerate-backups') {
        $user = arjen_require_verified_workspace_auth($pdo);
        $rateKey = 'totp:' . $user['uid'];
        $rate = arjen_check_rate_limit($pdo, $rateKey, 5, 600, 300);
        if (!$rate['allowed']) {
            arjen_json_response(429, [
                'error' => 'Too many failed attempts. Try again in ' . $rate['retryAfterSec'] . 's.',
            ]);
        }

        $code = $body['code'] ?? null;
        if (!is_string($code) || !preg_match('/^\d{6}$/', trim($code))) {
            arjen_json_response(400, ['error' => 'Enter your current 6-digit authenticator code.']);
        }

        $stored = arjen_load_totp_row($pdo, $user['uid']);
        if (!$stored || !$stored['enabled']) {
            arjen_json_response(404, ['error' => 'Authenticator is not enabled.']);
        }

        $secret = arjen_totp_unseal_secret($stored['secretMode'], $stored['secretPayload']);
        $check = arjen_verify_totp_code($secret, trim($code), 1);
        if (!$check['valid']) {
            arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
            arjen_json_response(401, ['error' => 'Invalid 6-digit authenticator code.']);
        }

        arjen_clear_rate_limit($pdo, $rateKey);
        $backupCodes = arjen_generate_backup_codes(8);
        $backupCodeHashes = array_map('arjen_hash_backup_code', $backupCodes);
        $nowIso = arjen_iso_now();

        $pdo->prepare(
            'UPDATE totp_configs SET backup_code_hashes = ?, last_verified_at = ?, updated_at = ? WHERE uid = ?'
        )->execute([json_encode($backupCodeHashes), $nowIso, $nowIso, $user['uid']]);

        arjen_json_response(200, [
            'backupCodes' => $backupCodes,
            'backupCodesRemaining' => count($backupCodeHashes),
        ]);
    }

    // POST /api/auth/totp/disable
    if ($subPath === '/disable') {
        $user = arjen_require_verified_workspace_auth($pdo);
        $rateKey = 'totp:' . $user['uid'];
        $rate = arjen_check_rate_limit($pdo, $rateKey, 5, 600, 300);
        if (!$rate['allowed']) {
            arjen_json_response(429, [
                'error' => 'Too many failed attempts. Try again in ' . $rate['retryAfterSec'] . 's.',
            ]);
        }

        $code = $body['code'] ?? null;
        if (!is_string($code)) {
            arjen_json_response(400, ['error' => 'Enter your 6-digit authenticator code or a backup code.']);
        }
        $trimmed = trim($code);

        $stored = arjen_load_totp_row($pdo, $user['uid']);
        if (!$stored || !$stored['enabled']) {
            arjen_json_response(200, ['disabled' => true]);
        }

        $authorized = false;
        if (preg_match('/^\d{6}$/', $trimmed)) {
            $secret = arjen_totp_unseal_secret($stored['secretMode'], $stored['secretPayload']);
            $check = arjen_verify_totp_code($secret, $trimmed, 1);
            $authorized = $check['valid'];
        } elseif (preg_match('/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i', $trimmed)) {
            $recovery = arjen_verify_and_consume_backup_code($trimmed, $stored['backupCodeHashes']);
            $authorized = $recovery['matched'];
        } else {
            arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
            arjen_json_response(400, ['error' => 'Enter a valid 6-digit code or backup recovery code.']);
        }

        if (!$authorized) {
            arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
            arjen_json_response(401, ['error' => 'Invalid authenticator or backup recovery code.']);
        }

        arjen_clear_rate_limit($pdo, $rateKey);
        $pdo->prepare('DELETE FROM totp_configs WHERE uid = ?')->execute([$user['uid']]);
        $authToken = arjen_issue_auth_token($user['uid'], (int) $user['passwordUpdatedAt'], true);

        arjen_json_response(200, ['disabled' => true, 'authToken' => $authToken]);
    }

    // POST /api/auth/totp/verify-session
    if ($subPath === '/verify-session') {
        $user = arjen_require_auth($pdo);
        $sessionToken = $body['sessionToken'] ?? null;
        if (!is_string($sessionToken)) {
            arjen_json_response(401, ['valid' => false]);
        }
        $verified = arjen_verify_token($sessionToken, '2fa-session');
        if (!$verified || ($verified['uid'] ?? '') !== $user['uid']) {
            arjen_json_response(401, ['valid' => false]);
        }
        arjen_json_response(200, ['valid' => true]);
    }

    arjen_json_response(404, ['error' => 'TOTP endpoint not found.']);
}
