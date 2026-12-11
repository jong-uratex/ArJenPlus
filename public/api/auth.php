<?php
declare(strict_types=1);

if (!defined('ARJEN_API_ENTRY')) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

function arjen_auth_substr(string $value, int $maxLen): string
{
    if (function_exists('mb_substr')) {
        return mb_substr($value, 0, $maxLen, 'UTF-8');
    }
    return substr($value, 0, $maxLen);
}

function arjen_get_totp_status_summary(PDO $pdo, string $uid): array
{
    $stmt = $pdo->prepare(
        'SELECT enabled, backup_code_hashes, enrolled_at, last_verified_at
         FROM totp_configs WHERE uid = ?'
    );
    $stmt->execute([$uid]);
    $row = $stmt->fetch();

    $backupCodesRemaining = 0;
    if (is_array($row) && !empty($row['backup_code_hashes'])) {
        $decoded = json_decode((string) $row['backup_code_hashes'], true);
        if (is_array($decoded)) {
            $backupCodesRemaining = count($decoded);
        }
    }

    $result = [
        'enabled' => is_array($row) && !empty($row['enabled']),
        'backupCodesRemaining' => $backupCodesRemaining,
        'serverEncrypted' => arjen_totp_encryption_key() !== '',
    ];
    if (is_array($row) && !empty($row['enrolled_at'])) {
        $result['enrolledAt'] = (string) $row['enrolled_at'];
    }
    if (is_array($row) && !empty($row['last_verified_at'])) {
        $result['lastVerifiedAt'] = (string) $row['last_verified_at'];
    }
    return $result;
}

function arjen_handle_auth_route(PDO $pdo, string $method, string $subPath, array $body): void
{
    header('Cache-Control: no-store');

    // POST /api/auth/register
    if ($method === 'POST' && $subPath === '/register') {
        $rateKey = 'reg:' . arjen_client_ip();
        $rate = arjen_check_rate_limit($pdo, $rateKey, 10, 900, 900);
        if (!$rate['allowed']) {
            arjen_json_response(429, [
                'error' => 'Too many registration attempts. Please try again in ' . $rate['retryAfterSec'] . 's.',
            ]);
        }
        arjen_record_rate_limit($pdo, $rateKey, 10, 900, 900);

        $fullName = is_string($body['fullName'] ?? null) ? arjen_auth_substr(trim($body['fullName']), 120) : '';
        $email = is_string($body['email'] ?? null) ? arjen_auth_substr(strtolower(trim($body['email'])), 254) : '';
        $password = is_string($body['password'] ?? null) ? $body['password'] : '';

        if ($fullName === '') {
            arjen_json_response(400, ['error' => 'Please enter your full name.']);
        }
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            arjen_json_response(400, ['error' => 'Please enter a valid email address.']);
        }
        $pwdLen = strlen($password);
        if ($pwdLen < 8 || $pwdLen > 128) {
            arjen_json_response(400, ['error' => 'Password must be between 8 and 128 characters.']);
        }

        $existsStmt = $pdo->prepare('SELECT uid FROM users WHERE email = ?');
        $existsStmt->execute([$email]);
        if ($existsStmt->fetch()) {
            arjen_json_response(409, [
                'error' => 'An account with this email already exists. Try signing in instead.',
            ]);
        }

        $uid = arjen_generate_uuid_v4();
        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $nowIso = arjen_iso_now();
        $pwdUpdatedAt = (int) round(microtime(true) * 1000);

        $pdo->prepare(
            "INSERT INTO users (
                uid, email, display_name, photo_url, password_hash,
                email_verified, password_updated_at, created_at, updated_at, last_login_at
            ) VALUES (?, ?, ?, '', ?, 0, ?, ?, ?, ?)"
        )->execute([$uid, $email, $fullName, $passwordHash, $pwdUpdatedAt, $nowIso, $nowIso, $nowIso]);

        $authToken = arjen_issue_auth_token($uid, $pwdUpdatedAt, true);
        arjen_json_response(201, [
            'user' => [
                'uid' => $uid,
                'email' => $email,
                'displayName' => $fullName,
                'photoURL' => '',
                'emailVerified' => false,
                'hasPassword' => true,
            ],
            'authToken' => $authToken,
            'totpStatus' => arjen_get_totp_status_summary($pdo, $uid),
        ]);
    }

    // POST /api/auth/login
    if ($method === 'POST' && $subPath === '/login') {
        $email = is_string($body['email'] ?? null) ? arjen_auth_substr(strtolower(trim($body['email'])), 254) : '';
        $password = is_string($body['password'] ?? null) ? $body['password'] : '';

        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
            arjen_json_response(400, ['error' => 'Please enter both your email and password.']);
        }

        $rateKey = 'login:' . arjen_client_ip() . ':' . $email;
        $rate = arjen_check_rate_limit($pdo, $rateKey, 5, 600, 300);
        if (!$rate['allowed']) {
            arjen_json_response(429, [
                'error' => 'Too many failed sign-in attempts. Please wait ' . $rate['retryAfterSec'] . ' seconds before retrying.',
            ]);
        }

        $stmt = $pdo->prepare(
            'SELECT uid, email, display_name, photo_url, password_hash, email_verified, password_updated_at
             FROM users WHERE email = ?'
        );
        $stmt->execute([$email]);
        $row = $stmt->fetch();

        if (!$row || !password_verify($password, (string) $row['password_hash'])) {
            arjen_record_rate_limit($pdo, $rateKey, 5, 600, 300);
            arjen_json_response(401, [
                'error' => 'Incorrect email or password. Please check your credentials and try again.',
            ]);
        }

        arjen_clear_rate_limit($pdo, $rateKey);
        $nowIso = arjen_iso_now();
        $pdo->prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE uid = ?')
            ->execute([$nowIso, $nowIso, $row['uid']]);

        $totpStatus = arjen_get_totp_status_summary($pdo, (string) $row['uid']);
        $authToken = arjen_issue_auth_token(
            (string) $row['uid'],
            (int) $row['password_updated_at'],
            empty($totpStatus['enabled'])
        );

        arjen_json_response(200, [
            'user' => [
                'uid' => (string) $row['uid'],
                'email' => (string) $row['email'],
                'displayName' => (string) $row['display_name'],
                'photoURL' => (string) ($row['photo_url'] ?? ''),
                'emailVerified' => !empty($row['email_verified']),
                'hasPassword' => true,
            ],
            'authToken' => $authToken,
            'totpStatus' => $totpStatus,
        ]);
    }

    // GET /api/auth/me
    if ($method === 'GET' && $subPath === '/me') {
        $user = arjen_require_auth($pdo);
        $totpStatus = arjen_get_totp_status_summary($pdo, $user['uid']);
        arjen_json_response(200, [
            'user' => [
                'uid' => $user['uid'],
                'email' => $user['email'],
                'displayName' => $user['displayName'],
                'photoURL' => $user['photoURL'],
                'emailVerified' => $user['emailVerified'],
                'hasPassword' => $user['hasPassword'],
            ],
            'totpStatus' => $totpStatus,
            'twoFactorVerified' => $user['twoFactorVerified'],
        ]);
    }

    // POST /api/auth/change-password
    if ($method === 'POST' && $subPath === '/change-password') {
        $user = arjen_require_verified_workspace_auth($pdo);
        $cur = is_string($body['currentPassword'] ?? null) ? $body['currentPassword'] : '';
        $next = is_string($body['newPassword'] ?? null) ? $body['newPassword'] : '';

        if ($cur === '') {
            arjen_json_response(400, ['error' => 'Enter your current password.']);
        }
        $nextLen = strlen($next);
        if ($nextLen < 8 || $nextLen > 128) {
            arjen_json_response(400, ['error' => 'New password must be between 8 and 128 characters.']);
        }

        $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE uid = ?');
        $stmt->execute([$user['uid']]);
        $row = $stmt->fetch();
        if (!$row || !password_verify($cur, (string) $row['password_hash'])) {
            arjen_json_response(401, ['error' => 'Current password is incorrect.']);
        }

        $nextHash = password_hash($next, PASSWORD_DEFAULT);
        $nextPwdUpdatedAt = (int) round(microtime(true) * 1000);
        $nowIso = arjen_iso_now();

        $pdo->prepare(
            'UPDATE users SET password_hash = ?, password_updated_at = ?, updated_at = ? WHERE uid = ?'
        )->execute([$nextHash, $nextPwdUpdatedAt, $nowIso, $user['uid']]);

        $authToken = arjen_issue_auth_token($user['uid'], $nextPwdUpdatedAt, true);
        arjen_json_response(200, ['ok' => true, 'authToken' => $authToken]);
    }

    // POST /api/auth/forgot-password
    if ($method === 'POST' && $subPath === '/forgot-password') {
        $rateKey = 'forgot:' . arjen_client_ip();
        $rate = arjen_check_rate_limit($pdo, $rateKey, 5, 900, 900);
        if (!$rate['allowed']) {
            arjen_json_response(429, [
                'error' => 'Too many reset requests. Please try again in ' . $rate['retryAfterSec'] . 's.',
            ]);
        }
        arjen_record_rate_limit($pdo, $rateKey, 5, 900, 900);

        $email = is_string($body['email'] ?? null) ? strtolower(trim($body['email'])) : '';
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            arjen_json_response(400, ['error' => 'Please enter a valid email address.']);
        }

        arjen_json_response(200, [
            'ok' => true,
            'message' => 'Password reset emails require an outbound SMTP relay configured on your hosting account. Ask your workspace administrator to update credentials or change your password under Security & 2FA once signed in.',
        ]);
    }

    // POST /api/auth/send-verification
    if ($method === 'POST' && $subPath === '/send-verification') {
        arjen_require_auth($pdo);
        arjen_json_response(400, [
            'error' => 'Outbound email delivery is not configured on this Hostinger PHP server. Configure SMTP to enable email verification.',
        ]);
    }

    arjen_json_response(404, ['error' => 'Auth endpoint not found.']);
}
