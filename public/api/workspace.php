<?php
declare(strict_types=1);

if (!defined('ARJEN_API_ENTRY')) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Forbidden']);
    exit;
}

const ARJEN_ID_SAFE_REGEX = '/^[a-zA-Z0-9_-]{1,128}$/';
const ARJEN_SLUG_SAFE_REGEX = '/^[a-z0-9-]{3,64}$/';
const ARJEN_HEX_COLOR_REGEX = '/^#[0-9a-fA-F]{6}$/';
const ARJEN_DEFAULT_BANNER_URL = '/assets/default-card-banner.jpg';
const ARJEN_DEFAULT_BANNER_POS = '50% 50%';
const ARJEN_DEFAULT_BANNER_ANIM = 'slice-kenburns';

function arjen_str_limit(mixed $value, int $maxLen, string $fallback = ''): string
{
    if (!is_string($value)) {
        return $fallback;
    }
    $trimmed = trim($value);
    if ($trimmed === '') {
        return $fallback;
    }
    if (function_exists('mb_substr')) {
        return mb_substr($trimmed, 0, $maxLen, 'UTF-8');
    }
    return substr($trimmed, 0, $maxLen);
}

function arjen_sanitize_id(mixed $raw, string $prefix): string
{
    $str = is_string($raw) ? $raw : '';
    $cleaned = substr((string) preg_replace('/[^a-zA-Z0-9_-]/', '-', $str), 0, 128);
    if (preg_match(ARJEN_ID_SAFE_REGEX, $cleaned)) {
        return $cleaned;
    }
    return $prefix . '-' . ((int) round(microtime(true) * 1000)) . '-' . bin2hex(random_bytes(2));
}

function arjen_sanitize_card_slug(string $raw, string $fallback = 'arjen-card'): string
{
    $normalized = strtolower(trim($raw));
    $normalized = (string) preg_replace('/[^a-z0-9]+/', '-', $normalized);
    $normalized = trim($normalized, '-');
    $normalized = substr($normalized, 0, 64);
    if (strlen($normalized) >= 3) {
        return $normalized;
    }
    $cleanFb = substr((string) preg_replace('/[^a-z0-9-]+/', '-', $fallback), 0, 50);
    return substr($cleanFb . '-card', 0, 64);
}

function arjen_default_card_slug(string $fullName, string $email, string $uid): string
{
    $baseSource = trim($fullName);
    if ($baseSource === '' && $email !== '') {
        $parts = explode('@', $email);
        $baseSource = $parts[0] ?? '';
    }
    if ($baseSource === '') {
        $baseSource = 'user-' . strtolower(substr($uid, 0, 6));
    }
    return arjen_sanitize_card_slug($baseSource, 'user-' . strtolower(substr($uid, 0, 6)));
}

function arjen_random_short_slug(int $length = 6): string
{
    $alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    $alphaLen = strlen($alphabet);
    $bytes = random_bytes($length);
    $result = '';
    for ($i = 0; $i < $length; $i++) {
        $result .= $alphabet[ord($bytes[$i]) % $alphaLen];
    }
    return $result;
}

function arjen_sanitize_hex_color(mixed $value, string $fallback): string
{
    if (!is_string($value)) {
        return $fallback;
    }
    $trimmed = trim($value);
    return preg_match(ARJEN_HEX_COLOR_REGEX, $trimmed) ? $trimmed : $fallback;
}

function arjen_normalize_banner_position(mixed $value): string
{
    if (!is_string($value)) {
        return ARJEN_DEFAULT_BANNER_POS;
    }
    if (preg_match('/^(100|[1-9]?[0-9])%\s+(100|[1-9]?[0-9])%$/', trim($value), $m)) {
        return $m[1] . '% ' . $m[2] . '%';
    }
    return ARJEN_DEFAULT_BANNER_POS;
}

function arjen_normalize_banner_animation(mixed $value): string
{
    $valid = ['slice-kenburns', 'zoom-pan', 'wave-ripple', 'curtain-split', 'parallax-glow'];
    if (is_string($value) && in_array($value, $valid, true)) {
        return $value;
    }
    return ARJEN_DEFAULT_BANNER_ANIM;
}

function arjen_theme_default_accent(string $theme): string
{
    return match ($theme) {
        'deep-navy' => '#002B5C',
        'emerald-corporate' => '#0F766E',
        'slate-minimal' => '#1E293B',
        default => '#0054A6',
    };
}

function arjen_handle_workspace_route(PDO $pdo, string $method, string $subPath, array $body): void
{
    header('Cache-Control: no-store');
    $user = arjen_require_verified_workspace_auth($pdo);
    $uid = $user['uid'];
    $driver = arjen_db_driver();

    // GET /api/workspace
    if ($method === 'GET' && ($subPath === '' || $subPath === '/')) {
        $mStmt = $pdo->prepare(
            'SELECT qr_generated, links_shortened, signatures_created, logos_downloaded
             FROM suite_metrics WHERE owner_id = ?'
        );
        $mStmt->execute([$uid]);
        $mRow = $mStmt->fetch();
        $metrics = $mRow ? [
            'qrGenerated' => (int) $mRow['qr_generated'],
            'linksShortened' => (int) $mRow['links_shortened'],
            'signaturesCreated' => (int) $mRow['signatures_created'],
            'logosDownloaded' => (int) $mRow['logos_downloaded'],
        ] : [
            'qrGenerated' => 0,
            'linksShortened' => 0,
            'signaturesCreated' => 0,
            'logosDownloaded' => 0,
        ];

        $pStmt = $pdo->prepare(
            'SELECT full_name, job_title, department, company, office_location, email,
                    mobile_phone, work_phone, website, bio, linkedin_url, facebook_url,
                    viber_number, whatsapp_number, avatar_url, banner_url, banner_position,
                    banner_animation, card_slug, card_theme, accent_color, card_published, updated_at
             FROM employee_profiles WHERE owner_id = ?'
        );
        $pStmt->execute([$uid]);
        $pRow = $pStmt->fetch();

        $defaultSlug = arjen_default_card_slug($user['displayName'], $user['email'], $uid);
        $validThemes = ['classic-blue', 'deep-navy', 'emerald-corporate', 'slate-minimal'];

        $employeeProfile = $pRow ? [
            'fullName' => (string) ($pRow['full_name'] ?? ''),
            'jobTitle' => (string) ($pRow['job_title'] ?? ''),
            'department' => (string) ($pRow['department'] ?? ''),
            'company' => (string) ($pRow['company'] ?? ''),
            'officeLocation' => (string) ($pRow['office_location'] ?? ''),
            'email' => (string) ($pRow['email'] ?? ''),
            'mobilePhone' => (string) ($pRow['mobile_phone'] ?? ''),
            'workPhone' => (string) ($pRow['work_phone'] ?? ''),
            'website' => (string) ($pRow['website'] ?? ''),
            'bio' => (string) ($pRow['bio'] ?? ''),
            'linkedinUrl' => (string) ($pRow['linkedin_url'] ?? ''),
            'facebookUrl' => (string) ($pRow['facebook_url'] ?? ''),
            'viberNumber' => (string) ($pRow['viber_number'] ?? ''),
            'whatsappNumber' => (string) ($pRow['whatsapp_number'] ?? ''),
            'avatarUrl' => (string) ($pRow['avatar_url'] ?? ''),
            'bannerUrl' => trim((string) ($pRow['banner_url'] ?? '')) !== ''
                ? (string) $pRow['banner_url']
                : ARJEN_DEFAULT_BANNER_URL,
            'bannerPosition' => arjen_normalize_banner_position($pRow['banner_position'] ?? null),
            'bannerAnimation' => arjen_normalize_banner_animation($pRow['banner_animation'] ?? null),
            'cardSlug' => (string) ($pRow['card_slug'] ?? $defaultSlug),
            'cardTheme' => in_array((string) ($pRow['card_theme'] ?? ''), $validThemes, true)
                ? (string) $pRow['card_theme']
                : 'classic-blue',
            'accentColor' => (string) ($pRow['accent_color'] ?? '#0054A6'),
            'cardPublished' => !empty($pRow['card_published']),
            'updatedAt' => (string) ($pRow['updated_at'] ?? arjen_iso_now()),
        ] : [
            'fullName' => arjen_str_limit($user['displayName'], 120),
            'jobTitle' => '',
            'department' => '',
            'company' => '',
            'officeLocation' => '',
            'email' => arjen_str_limit($user['email'], 254),
            'mobilePhone' => '',
            'workPhone' => '',
            'website' => '',
            'bio' => '',
            'linkedinUrl' => '',
            'facebookUrl' => '',
            'viberNumber' => '',
            'whatsappNumber' => '',
            'avatarUrl' => arjen_str_limit($user['photoURL'], 80000),
            'bannerUrl' => ARJEN_DEFAULT_BANNER_URL,
            'bannerPosition' => ARJEN_DEFAULT_BANNER_POS,
            'bannerAnimation' => ARJEN_DEFAULT_BANNER_ANIM,
            'cardSlug' => $defaultSlug,
            'cardTheme' => 'classic-blue',
            'accentColor' => '#0054A6',
            'cardPublished' => true,
        ];

        $sStmt = $pdo->prepare(
            'SELECT full_name, job_title, department, contact_number, email, company, address
             FROM signature_profiles WHERE owner_id = ?'
        );
        $sStmt->execute([$uid]);
        $sRow = $sStmt->fetch();

        $signatureProfile = $sRow ? [
            'fullName' => (string) ($sRow['full_name'] ?? ''),
            'jobTitle' => (string) ($sRow['job_title'] ?? ''),
            'department' => (string) ($sRow['department'] ?? ''),
            'contactNumber' => (string) ($sRow['contact_number'] ?? ''),
            'email' => (string) ($sRow['email'] ?? ''),
            'company' => (string) ($sRow['company'] ?? ''),
            'address' => (string) ($sRow['address'] ?? ''),
        ] : [
            'fullName' => $employeeProfile['fullName'],
            'jobTitle' => $employeeProfile['jobTitle'],
            'department' => $employeeProfile['department'],
            'contactNumber' => $employeeProfile['mobilePhone'] !== ''
                ? $employeeProfile['mobilePhone']
                : $employeeProfile['workPhone'],
            'email' => $employeeProfile['email'],
            'company' => $employeeProfile['company'],
            'address' => $employeeProfile['officeLocation'],
        ];

        $qrStmt = $pdo->prepare(
            'SELECT id, label, type, payload, fg_color, bg_color, include_logo, created_at
             FROM qr_presets WHERE owner_id = ? ORDER BY created_at DESC LIMIT 15'
        );
        $qrStmt->execute([$uid]);
        $qrHistory = array_map(static fn (array $r): array => [
            'id' => (string) $r['id'],
            'label' => (string) $r['label'],
            'type' => (string) $r['type'],
            'payload' => (string) $r['payload'],
            'fgColor' => (string) $r['fg_color'],
            'bgColor' => (string) $r['bg_color'],
            'includeLogo' => !empty($r['include_logo']),
            'createdAt' => (string) $r['created_at'],
        ], $qrStmt->fetchAll());

        $lnkStmt = $pdo->prepare(
            'SELECT id, title, original_url, short_url, slug, provider, clicks, is_active, created_at
             FROM short_links WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100'
        );
        $lnkStmt->execute([$uid]);
        $shortLinks = array_map(static fn (array $r): array => [
            'id' => (string) $r['id'],
            'title' => (string) $r['title'],
            'originalUrl' => (string) $r['original_url'],
            'shortUrl' => (string) $r['short_url'],
            'slug' => (string) $r['slug'],
            'provider' => (string) $r['provider'],
            'clicks' => (int) $r['clicks'],
            'isActive' => ((int) $r['is_active']) !== 0,
            'createdAt' => (string) $r['created_at'],
        ], $lnkStmt->fetchAll());

        $actStmt = $pdo->prepare(
            'SELECT id, tool, action, detail, created_at
             FROM activity_entries WHERE owner_id = ? ORDER BY created_at DESC LIMIT 20'
        );
        $actStmt->execute([$uid]);
        $activity = array_map(static fn (array $r): array => [
            'id' => (string) $r['id'],
            'tool' => (string) $r['tool'],
            'action' => (string) $r['action'],
            'detail' => (string) $r['detail'],
            'timestamp' => (string) $r['created_at'],
        ], $actStmt->fetchAll());

        arjen_json_response(200, [
            'metrics' => $metrics,
            'qrHistory' => $qrHistory,
            'shortLinks' => $shortLinks,
            'signatureProfile' => $signatureProfile,
            'employeeProfile' => $employeeProfile,
            'activity' => $activity,
        ]);
    }

    // POST /api/workspace/qr-presets
    if ($method === 'POST' && $subPath === '/qr-presets') {
        $id = arjen_sanitize_id($body['id'] ?? null, 'qr');
        $label = arjen_str_limit($body['label'] ?? null, 120, 'Saved QR');
        $validTypes = ['url', 'text', 'wifi', 'vcard', 'email'];
        $type = (is_string($body['type'] ?? null) && in_array($body['type'], $validTypes, true))
            ? $body['type']
            : 'url';
        $payload = arjen_str_limit($body['payload'] ?? null, 2048, 'https://example.com');
        $fgColor = arjen_sanitize_hex_color($body['fgColor'] ?? null, '#0054A6');
        $bgColor = arjen_sanitize_hex_color($body['bgColor'] ?? null, '#FFFFFF');
        $includeLogo = !empty($body['includeLogo']) ? 1 : 0;
        $createdAt = arjen_str_limit($body['createdAt'] ?? null, 64, arjen_iso_now());

        if ($driver === 'mysql') {
            $pdo->prepare(
                'INSERT INTO qr_presets (id, owner_id, label, type, payload, fg_color, bg_color, include_logo, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    label = VALUES(label),
                    type = VALUES(type),
                    payload = VALUES(payload),
                    fg_color = VALUES(fg_color),
                    bg_color = VALUES(bg_color),
                    include_logo = VALUES(include_logo)'
            )->execute([$id, $uid, $label, $type, $payload, $fgColor, $bgColor, $includeLogo, $createdAt]);
        } else {
            $pdo->prepare(
                'INSERT INTO qr_presets (id, owner_id, label, type, payload, fg_color, bg_color, include_logo, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(owner_id, id) DO UPDATE SET
                    label = excluded.label,
                    type = excluded.type,
                    payload = excluded.payload,
                    fg_color = excluded.fg_color,
                    bg_color = excluded.bg_color,
                    include_logo = excluded.include_logo'
            )->execute([$id, $uid, $label, $type, $payload, $fgColor, $bgColor, $includeLogo, $createdAt]);
        }

        arjen_json_response(200, [
            'id' => $id,
            'label' => $label,
            'type' => $type,
            'payload' => $payload,
            'fgColor' => $fgColor,
            'bgColor' => $bgColor,
            'includeLogo' => (bool) $includeLogo,
            'createdAt' => $createdAt,
        ]);
    }

    // DELETE /api/workspace/qr-presets/{id}
    if ($method === 'DELETE' && preg_match('#^/qr-presets/([^/]+)$#', $subPath, $m)) {
        $id = arjen_sanitize_id(urldecode($m[1]), 'qr');
        $pdo->prepare('DELETE FROM qr_presets WHERE owner_id = ? AND id = ?')->execute([$uid, $id]);
        arjen_json_response(200, ['deleted' => true]);
    }

    // GET /api/workspace/short-urls/check
    if ($method === 'GET' && $subPath === '/short-urls/check') {
        $rawSlug = is_string($_GET['slug'] ?? null) ? $_GET['slug'] : '';
        $normalized = arjen_sanitize_card_slug($rawSlug, '');
        if (!preg_match(ARJEN_SLUG_SAFE_REGEX, $normalized)) {
            arjen_json_response(200, ['available' => false, 'ownedByMe' => false, 'normalizedSlug' => $normalized]);
        }

        $stmt = $pdo->prepare('SELECT owner_id FROM public_short_urls WHERE id = ?');
        $stmt->execute([$normalized]);
        $row = $stmt->fetch();
        if (!$row) {
            arjen_json_response(200, ['available' => true, 'ownedByMe' => false, 'normalizedSlug' => $normalized]);
        }
        $ownedByMe = ((string) $row['owner_id']) === $uid;
        arjen_json_response(200, ['available' => $ownedByMe, 'ownedByMe' => $ownedByMe, 'normalizedSlug' => $normalized]);
    }

    // POST /api/workspace/short-urls
    if ($method === 'POST' && $subPath === '/short-urls') {
        $autoSlug = arjen_random_short_slug(6);
        $rawSlug = (is_string($body['slug'] ?? null) && trim($body['slug']) !== '') ? $body['slug'] : $autoSlug;
        $candidateSlug = arjen_sanitize_card_slug((string) $rawSlug, $autoSlug);

        if (!preg_match(ARJEN_SLUG_SAFE_REGEX, $candidateSlug)) {
            arjen_json_response(400, ['error' => 'Custom slug must be 3 to 64 lowercase letters, numbers, or hyphens.']);
        }

        $trimmedUrl = arjen_str_limit($body['originalUrl'] ?? null, 2048);
        if (!preg_match('/^https?:\/\//i', $trimmedUrl)) {
            arjen_json_response(400, ['error' => 'Destination URL must start with http:// or https://.']);
        }

        $cleanTitle = arjen_str_limit($body['title'] ?? null, 120, 'Short Link');
        $stmt = $pdo->prepare('SELECT owner_id FROM public_short_urls WHERE id = ?');
        $stmt->execute([$candidateSlug]);
        $existing = $stmt->fetch();

        if ($existing && ((string) $existing['owner_id']) !== $uid) {
            arjen_json_response(409, [
                'code' => 'SLUG_CONFLICT',
                'error' => 'The custom slug "' . $candidateSlug . '" is already taken. Please pick a different slug.',
            ]);
        }

        $nowIso = arjen_iso_now();
        if ($driver === 'mysql') {
            $pdo->prepare(
                'INSERT INTO public_short_urls (id, owner_id, original_url, title, is_active, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 1, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    original_url = VALUES(original_url),
                    title = VALUES(title),
                    is_active = 1,
                    updated_at = VALUES(updated_at)'
            )->execute([$candidateSlug, $uid, $trimmedUrl, $cleanTitle, $nowIso, $nowIso]);
        } else {
            $pdo->prepare(
                'INSERT INTO public_short_urls (id, owner_id, original_url, title, is_active, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 1, ?, ?)
                 ON CONFLICT(id) DO UPDATE SET
                    original_url = excluded.original_url,
                    title = excluded.title,
                    is_active = 1,
                    updated_at = excluded.updated_at'
            )->execute([$candidateSlug, $uid, $trimmedUrl, $cleanTitle, $nowIso, $nowIso]);
        }

        arjen_json_response(200, ['slug' => $candidateSlug]);
    }

    // POST /api/workspace/short-links
    if ($method === 'POST' && $subPath === '/short-links') {
        $id = arjen_sanitize_id($body['id'] ?? null, 'lnk');
        $title = arjen_str_limit($body['title'] ?? null, 120, 'Shortened Link');
        $originalUrl = arjen_str_limit($body['originalUrl'] ?? null, 2048);
        $shortUrl = arjen_str_limit($body['shortUrl'] ?? null, 2048);
        $slug = strtolower(arjen_str_limit($body['slug'] ?? null, 64, 'link'));
        $validProviders = ['native', 'shlink', 'kutt', 'portable', 'yourls', 'uratex-portable'];
        $provider = (is_string($body['provider'] ?? null) && in_array($body['provider'], $validProviders, true))
            ? $body['provider']
            : 'native';
        $clicks = max(0, (int) ($body['clicks'] ?? 0));
        $isActive = ($body['isActive'] ?? true) !== false ? 1 : 0;
        $createdAt = arjen_str_limit($body['createdAt'] ?? null, 64, arjen_iso_now());
        $updatedAt = arjen_iso_now();

        if ($driver === 'mysql') {
            $pdo->prepare(
                'INSERT INTO short_links (
                    id, owner_id, title, original_url, short_url, slug, provider, clicks, is_active, created_at, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    title = VALUES(title),
                    original_url = VALUES(original_url),
                    short_url = VALUES(short_url),
                    slug = VALUES(slug),
                    provider = VALUES(provider),
                    is_active = VALUES(is_active),
                    updated_at = VALUES(updated_at)'
            )->execute([$id, $uid, $title, $originalUrl, $shortUrl, $slug, $provider, $clicks, $isActive, $createdAt, $updatedAt]);
        } else {
            $pdo->prepare(
                'INSERT INTO short_links (
                    id, owner_id, title, original_url, short_url, slug, provider, clicks, is_active, created_at, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(owner_id, id) DO UPDATE SET
                    title = excluded.title,
                    original_url = excluded.original_url,
                    short_url = excluded.short_url,
                    slug = excluded.slug,
                    provider = excluded.provider,
                    is_active = excluded.is_active,
                    updated_at = excluded.updated_at'
            )->execute([$id, $uid, $title, $originalUrl, $shortUrl, $slug, $provider, $clicks, $isActive, $createdAt, $updatedAt]);
        }

        arjen_json_response(200, [
            'id' => $id,
            'title' => $title,
            'originalUrl' => $originalUrl,
            'shortUrl' => $shortUrl,
            'slug' => $slug,
            'provider' => $provider,
            'clicks' => $clicks,
            'isActive' => (bool) $isActive,
            'createdAt' => $createdAt,
        ]);
    }

    // PATCH /api/workspace/short-links/{id}
    if ($method === 'PATCH' && preg_match('#^/short-links/([^/]+)$#', $subPath, $m)) {
        $id = arjen_sanitize_id(urldecode($m[1]), 'lnk');
        $trimmedUrl = arjen_str_limit($body['originalUrl'] ?? null, 2048);
        if (!preg_match('/^https?:\/\//i', $trimmedUrl)) {
            arjen_json_response(400, ['error' => 'Destination URL must start with http:// or https://.']);
        }
        $cleanTitle = arjen_str_limit($body['title'] ?? null, 120, 'Short Link');
        $nextActive = !empty($body['isActive']);
        $nowIso = arjen_iso_now();

        $stmt = $pdo->prepare('SELECT slug, provider FROM short_links WHERE owner_id = ? AND id = ?');
        $stmt->execute([$uid, $id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            arjen_json_response(404, ['error' => 'Short link not found.']);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'UPDATE short_links SET title = ?, original_url = ?, is_active = ?, updated_at = ?
                 WHERE owner_id = ? AND id = ?'
            )->execute([$cleanTitle, $trimmedUrl, $nextActive ? 1 : 0, $nowIso, $uid, $id]);

            if (($existing['provider'] ?? '') === 'native' && preg_match(ARJEN_SLUG_SAFE_REGEX, (string) $existing['slug'])) {
                $pdo->prepare(
                    'UPDATE public_short_urls SET title = ?, original_url = ?, is_active = ?, updated_at = ?
                     WHERE id = ? AND owner_id = ?'
                )->execute([$cleanTitle, $trimmedUrl, $nextActive ? 1 : 0, $nowIso, $existing['slug'], $uid]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        arjen_json_response(200, [
            'title' => $cleanTitle,
            'originalUrl' => $trimmedUrl,
            'isActive' => $nextActive,
        ]);
    }

    // POST /api/workspace/short-links/{id}/click
    if ($method === 'POST' && preg_match('#^/short-links/([^/]+)/click$#', $subPath, $m)) {
        $id = arjen_sanitize_id(urldecode($m[1]), 'lnk');
        $pdo->prepare(
            'UPDATE short_links SET clicks = clicks + 1, updated_at = ? WHERE owner_id = ? AND id = ?'
        )->execute([arjen_iso_now(), $uid, $id]);
        arjen_json_response(200, ['ok' => true]);
    }

    // DELETE /api/workspace/short-links/{id}
    if ($method === 'DELETE' && preg_match('#^/short-links/([^/]+)$#', $subPath, $m)) {
        $id = arjen_sanitize_id(urldecode($m[1]), 'lnk');
        $stmt = $pdo->prepare('SELECT slug, provider FROM short_links WHERE owner_id = ? AND id = ?');
        $stmt->execute([$uid, $id]);
        $existing = $stmt->fetch();

        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE FROM short_links WHERE owner_id = ? AND id = ?')->execute([$uid, $id]);
            if ($existing && ($existing['provider'] ?? '') === 'native' && preg_match(ARJEN_SLUG_SAFE_REGEX, (string) $existing['slug'])) {
                $pdo->prepare('DELETE FROM public_short_urls WHERE id = ? AND owner_id = ?')
                    ->execute([$existing['slug'], $uid]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        arjen_json_response(200, ['deleted' => true]);
    }

    // PUT /api/workspace/signature
    if ($method === 'PUT' && $subPath === '/signature') {
        $normalized = [
            'fullName' => arjen_str_limit($body['fullName'] ?? null, 120),
            'jobTitle' => arjen_str_limit($body['jobTitle'] ?? null, 120),
            'department' => arjen_str_limit($body['department'] ?? null, 120),
            'contactNumber' => arjen_str_limit($body['contactNumber'] ?? null, 64),
            'email' => arjen_str_limit($body['email'] ?? null, 254),
            'company' => arjen_str_limit($body['company'] ?? null, 160),
            'address' => arjen_str_limit($body['address'] ?? null, 300),
        ];
        $nowIso = arjen_iso_now();

        if ($driver === 'mysql') {
            $pdo->prepare(
                'INSERT INTO signature_profiles (
                    owner_id, full_name, job_title, department, contact_number, email, company, address, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    full_name = VALUES(full_name),
                    job_title = VALUES(job_title),
                    department = VALUES(department),
                    contact_number = VALUES(contact_number),
                    email = VALUES(email),
                    company = VALUES(company),
                    address = VALUES(address),
                    updated_at = VALUES(updated_at)'
            )->execute([
                $uid,
                $normalized['fullName'],
                $normalized['jobTitle'],
                $normalized['department'],
                $normalized['contactNumber'],
                $normalized['email'],
                $normalized['company'],
                $normalized['address'],
                $nowIso,
            ]);
        } else {
            $pdo->prepare(
                'INSERT INTO signature_profiles (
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
                    updated_at = excluded.updated_at'
            )->execute([
                $uid,
                $normalized['fullName'],
                $normalized['jobTitle'],
                $normalized['department'],
                $normalized['contactNumber'],
                $normalized['email'],
                $normalized['company'],
                $normalized['address'],
                $nowIso,
            ]);
        }

        arjen_json_response(200, $normalized);
    }

    // PUT /api/workspace/profile
    if ($method === 'PUT' && $subPath === '/profile') {
        $p = is_array($body['profile'] ?? null) ? $body['profile'] : [];
        $previousSlug = is_string($body['previousSlug'] ?? null)
            ? strtolower(trim($body['previousSlug']))
            : null;

        $validThemes = ['classic-blue', 'deep-navy', 'emerald-corporate', 'slate-minimal'];
        $cardTheme = (is_string($p['cardTheme'] ?? null) && in_array($p['cardTheme'], $validThemes, true))
            ? $p['cardTheme']
            : 'classic-blue';

        $fullName = arjen_str_limit($p['fullName'] ?? null, 120);
        $email = arjen_str_limit($p['email'] ?? null, 254);
        $slugInput = arjen_str_limit($p['cardSlug'] ?? null, 64);
        $safeSlug = arjen_sanitize_card_slug(
            $slugInput !== '' ? $slugInput : ($fullName !== '' ? $fullName : $email),
            'user-' . strtolower(substr($uid, 0, 6))
        );

        if (!preg_match(ARJEN_SLUG_SAFE_REGEX, $safeSlug)) {
            arjen_json_response(400, ['error' => 'Card slug must be 3 to 64 lowercase letters, numbers, or hyphens.']);
        }

        $cStmt = $pdo->prepare('SELECT owner_id FROM public_cards WHERE id = ?');
        $cStmt->execute([$safeSlug]);
        $existingCard = $cStmt->fetch();
        if ($existingCard && ((string) $existingCard['owner_id']) !== $uid) {
            arjen_json_response(409, [
                'code' => 'SLUG_CONFLICT',
                'error' => 'The custom link "' . $safeSlug . '" is already claimed by another user. Please choose a different slug.',
            ]);
        }

        $bannerVal = arjen_str_limit($p['bannerUrl'] ?? null, 120000);
        $normalized = [
            'fullName' => $fullName,
            'jobTitle' => arjen_str_limit($p['jobTitle'] ?? null, 120),
            'department' => arjen_str_limit($p['department'] ?? null, 120),
            'company' => arjen_str_limit($p['company'] ?? null, 160),
            'officeLocation' => arjen_str_limit($p['officeLocation'] ?? null, 300),
            'email' => $email,
            'mobilePhone' => arjen_str_limit($p['mobilePhone'] ?? null, 64),
            'workPhone' => arjen_str_limit($p['workPhone'] ?? null, 64),
            'website' => arjen_str_limit($p['website'] ?? null, 512),
            'bio' => arjen_str_limit($p['bio'] ?? null, 320),
            'linkedinUrl' => arjen_str_limit($p['linkedinUrl'] ?? null, 512),
            'facebookUrl' => arjen_str_limit($p['facebookUrl'] ?? null, 512),
            'viberNumber' => arjen_str_limit($p['viberNumber'] ?? null, 64),
            'whatsappNumber' => arjen_str_limit($p['whatsappNumber'] ?? null, 64),
            'avatarUrl' => arjen_str_limit($p['avatarUrl'] ?? null, 80000),
            'bannerUrl' => $bannerVal !== '' ? $bannerVal : ARJEN_DEFAULT_BANNER_URL,
            'bannerPosition' => arjen_normalize_banner_position($p['bannerPosition'] ?? null),
            'bannerAnimation' => arjen_normalize_banner_animation($p['bannerAnimation'] ?? null),
            'cardSlug' => $safeSlug,
            'cardTheme' => $cardTheme,
            'accentColor' => arjen_sanitize_hex_color($p['accentColor'] ?? null, arjen_theme_default_accent($cardTheme)),
            'cardPublished' => !empty($p['cardPublished']),
        ];

        $nowIso = arjen_iso_now();
        $pubInt = $normalized['cardPublished'] ? 1 : 0;

        $pdo->beginTransaction();
        try {
            if ($driver === 'mysql') {
                $pdo->prepare(
                    'INSERT INTO public_cards (
                        id, owner_id, is_published, full_name, job_title, department, company,
                        office_location, email, mobile_phone, work_phone, website, bio,
                        linkedin_url, facebook_url, viber_number, whatsapp_number, avatar_url,
                        banner_url, banner_position, banner_animation, card_theme, accent_color,
                        created_at, updated_at
                     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        is_published = VALUES(is_published),
                        full_name = VALUES(full_name),
                        job_title = VALUES(job_title),
                        department = VALUES(department),
                        company = VALUES(company),
                        office_location = VALUES(office_location),
                        email = VALUES(email),
                        mobile_phone = VALUES(mobile_phone),
                        work_phone = VALUES(work_phone),
                        website = VALUES(website),
                        bio = VALUES(bio),
                        linkedin_url = VALUES(linkedin_url),
                        facebook_url = VALUES(facebook_url),
                        viber_number = VALUES(viber_number),
                        whatsapp_number = VALUES(whatsapp_number),
                        avatar_url = VALUES(avatar_url),
                        banner_url = VALUES(banner_url),
                        banner_position = VALUES(banner_position),
                        banner_animation = VALUES(banner_animation),
                        card_theme = VALUES(card_theme),
                        accent_color = VALUES(accent_color),
                        updated_at = VALUES(updated_at)'
                )->execute([
                    $normalized['cardSlug'], $uid, $pubInt, $normalized['fullName'],
                    $normalized['jobTitle'], $normalized['department'], $normalized['company'],
                    $normalized['officeLocation'], $normalized['email'], $normalized['mobilePhone'],
                    $normalized['workPhone'], $normalized['website'], $normalized['bio'],
                    $normalized['linkedinUrl'], $normalized['facebookUrl'], $normalized['viberNumber'],
                    $normalized['whatsappNumber'], $normalized['avatarUrl'], $normalized['bannerUrl'],
                    $normalized['bannerPosition'], $normalized['bannerAnimation'],
                    $normalized['cardTheme'], $normalized['accentColor'], $nowIso, $nowIso,
                ]);
            } else {
                $pdo->prepare(
                    'INSERT INTO public_cards (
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
                        updated_at = excluded.updated_at'
                )->execute([
                    $normalized['cardSlug'], $uid, $pubInt, $normalized['fullName'],
                    $normalized['jobTitle'], $normalized['department'], $normalized['company'],
                    $normalized['officeLocation'], $normalized['email'], $normalized['mobilePhone'],
                    $normalized['workPhone'], $normalized['website'], $normalized['bio'],
                    $normalized['linkedinUrl'], $normalized['facebookUrl'], $normalized['viberNumber'],
                    $normalized['whatsappNumber'], $normalized['avatarUrl'], $normalized['bannerUrl'],
                    $normalized['bannerPosition'], $normalized['bannerAnimation'],
                    $normalized['cardTheme'], $normalized['accentColor'], $nowIso, $nowIso,
                ]);
            }

            if ($previousSlug !== null && $previousSlug !== $normalized['cardSlug'] && preg_match(ARJEN_SLUG_SAFE_REGEX, $previousSlug)) {
                $pdo->prepare('DELETE FROM public_cards WHERE id = ? AND owner_id = ?')
                    ->execute([$previousSlug, $uid]);
            }

            if ($driver === 'mysql') {
                $pdo->prepare(
                    'INSERT INTO employee_profiles (
                        owner_id, full_name, job_title, department, company, office_location, email,
                        mobile_phone, work_phone, website, bio, linkedin_url, facebook_url,
                        viber_number, whatsapp_number, avatar_url, banner_url, banner_position,
                        banner_animation, card_slug, card_theme, accent_color, card_published, updated_at
                     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        full_name = VALUES(full_name),
                        job_title = VALUES(job_title),
                        department = VALUES(department),
                        company = VALUES(company),
                        office_location = VALUES(office_location),
                        email = VALUES(email),
                        mobile_phone = VALUES(mobile_phone),
                        work_phone = VALUES(work_phone),
                        website = VALUES(website),
                        bio = VALUES(bio),
                        linkedin_url = VALUES(linkedin_url),
                        facebook_url = VALUES(facebook_url),
                        viber_number = VALUES(viber_number),
                        whatsapp_number = VALUES(whatsapp_number),
                        avatar_url = VALUES(avatar_url),
                        banner_url = VALUES(banner_url),
                        banner_position = VALUES(banner_position),
                        banner_animation = VALUES(banner_animation),
                        card_slug = VALUES(card_slug),
                        card_theme = VALUES(card_theme),
                        accent_color = VALUES(accent_color),
                        card_published = VALUES(card_published),
                        updated_at = VALUES(updated_at)'
                )->execute([
                    $uid, $normalized['fullName'], $normalized['jobTitle'], $normalized['department'],
                    $normalized['company'], $normalized['officeLocation'], $normalized['email'],
                    $normalized['mobilePhone'], $normalized['workPhone'], $normalized['website'],
                    $normalized['bio'], $normalized['linkedinUrl'], $normalized['facebookUrl'],
                    $normalized['viberNumber'], $normalized['whatsappNumber'], $normalized['avatarUrl'],
                    $normalized['bannerUrl'], $normalized['bannerPosition'], $normalized['bannerAnimation'],
                    $normalized['cardSlug'], $normalized['cardTheme'], $normalized['accentColor'],
                    $pubInt, $nowIso,
                ]);
            } else {
                $pdo->prepare(
                    'INSERT INTO employee_profiles (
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
                        updated_at = excluded.updated_at'
                )->execute([
                    $uid, $normalized['fullName'], $normalized['jobTitle'], $normalized['department'],
                    $normalized['company'], $normalized['officeLocation'], $normalized['email'],
                    $normalized['mobilePhone'], $normalized['workPhone'], $normalized['website'],
                    $normalized['bio'], $normalized['linkedinUrl'], $normalized['facebookUrl'],
                    $normalized['viberNumber'], $normalized['whatsappNumber'], $normalized['avatarUrl'],
                    $normalized['bannerUrl'], $normalized['bannerPosition'], $normalized['bannerAnimation'],
                    $normalized['cardSlug'], $normalized['cardTheme'], $normalized['accentColor'],
                    $pubInt, $nowIso,
                ]);
            }

            $nextDisplayName = $normalized['fullName'] !== '' ? $normalized['fullName'] : $user['displayName'];
            $pdo->prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE uid = ?')
                ->execute([$nextDisplayName, $nowIso, $uid]);

            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $normalized['updatedAt'] = $nowIso;
        arjen_json_response(200, $normalized);
    }

    // POST /api/workspace/metrics/increment
    if ($method === 'POST' && $subPath === '/metrics/increment') {
        $metricColumns = [
            'qrGenerated' => 'qr_generated',
            'linksShortened' => 'links_shortened',
            'signaturesCreated' => 'signatures_created',
            'logosDownloaded' => 'logos_downloaded',
        ];
        $key = is_string($body['metricKey'] ?? null) ? $body['metricKey'] : '';
        if (!isset($metricColumns[$key])) {
            arjen_json_response(400, ['error' => 'Invalid metric key.']);
        }
        $col = $metricColumns[$key];
        $nowIso = arjen_iso_now();

        if ($driver === 'mysql') {
            $pdo->prepare(
                "INSERT INTO suite_metrics (owner_id, qr_generated, links_shortened, signatures_created, logos_downloaded, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE {$col} = {$col} + 1, updated_at = VALUES(updated_at)"
            )->execute([
                $uid,
                $key === 'qrGenerated' ? 1 : 0,
                $key === 'linksShortened' ? 1 : 0,
                $key === 'signaturesCreated' ? 1 : 0,
                $key === 'logosDownloaded' ? 1 : 0,
                $nowIso,
            ]);
        } else {
            $pdo->prepare(
                "INSERT INTO suite_metrics (owner_id, qr_generated, links_shortened, signatures_created, logos_downloaded, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON CONFLICT(owner_id) DO UPDATE SET {$col} = {$col} + 1, updated_at = excluded.updated_at"
            )->execute([
                $uid,
                $key === 'qrGenerated' ? 1 : 0,
                $key === 'linksShortened' ? 1 : 0,
                $key === 'signaturesCreated' ? 1 : 0,
                $key === 'logosDownloaded' ? 1 : 0,
                $nowIso,
            ]);
        }

        arjen_json_response(200, ['ok' => true]);
    }

    // POST /api/workspace/activity
    if ($method === 'POST' && $subPath === '/activity') {
        $id = arjen_sanitize_id('act-' . ((int) round(microtime(true) * 1000)) . '-' . bin2hex(random_bytes(2)), 'act');
        $validTools = ['profile', 'security', 'card', 'qr', 'shortener', 'signature', 'logos'];
        $tool = (is_string($body['tool'] ?? null) && in_array($body['tool'], $validTools, true))
            ? $body['tool']
            : 'qr';
        $action = arjen_str_limit($body['action'] ?? null, 160, 'Workspace Action');
        $detail = arjen_str_limit($body['detail'] ?? null, 240);
        $createdAt = arjen_iso_now();

        $pdo->prepare(
            'INSERT INTO activity_entries (id, owner_id, tool, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([$id, $uid, $tool, $action, $detail, $createdAt]);

        arjen_json_response(200, [
            'id' => $id,
            'tool' => $tool,
            'action' => $action,
            'detail' => $detail,
            'timestamp' => $createdAt,
        ]);
    }

    arjen_json_response(404, ['error' => 'Workspace endpoint not found.']);
}

function arjen_handle_public_route(PDO $pdo, string $method, string $subPath): void
{
    if ($method !== 'GET') {
        arjen_json_response(405, ['error' => 'Method not allowed.']);
    }

    // GET /api/public/short-urls/{slug}
    if (preg_match('#^/short-urls/([^/]+)$#', $subPath, $m)) {
        $cleanSlug = strtolower(trim(urldecode($m[1])));
        if (!preg_match(ARJEN_SLUG_SAFE_REGEX, $cleanSlug)) {
            arjen_json_response(404, ['error' => 'Short URL not found.']);
        }

        $stmt = $pdo->prepare('SELECT owner_id, original_url, title, is_active FROM public_short_urls WHERE id = ?');
        $stmt->execute([$cleanSlug]);
        $row = $stmt->fetch();

        if (!$row || !preg_match('/^https?:\/\//i', (string) $row['original_url'])) {
            arjen_json_response(404, ['error' => 'Short URL not found.']);
        }

        $isActive = ((int) $row['is_active']) !== 0;
        if ($isActive) {
            $pdo->prepare(
                "UPDATE short_links SET clicks = clicks + 1, updated_at = ?
                 WHERE owner_id = ? AND slug = ? AND provider = 'native'"
            )->execute([arjen_iso_now(), $row['owner_id'], $cleanSlug]);
        }

        arjen_json_response(200, [
            'originalUrl' => (string) $row['original_url'],
            'title' => (string) ($row['title'] ?: 'Short Link'),
            'isActive' => $isActive,
        ]);
    }

    // GET /api/public/cards/{slug}
    if (preg_match('#^/cards/([^/]+)$#', $subPath, $m)) {
        $cleanSlug = strtolower(trim(urldecode($m[1])));
        if (!preg_match(ARJEN_SLUG_SAFE_REGEX, $cleanSlug)) {
            arjen_json_response(404, ['error' => 'Business card not found.']);
        }

        $stmt = $pdo->prepare(
            'SELECT id, owner_id, is_published, full_name, job_title, department, company,
                    office_location, email, mobile_phone, work_phone, website, bio,
                    linkedin_url, facebook_url, viber_number, whatsapp_number, avatar_url,
                    banner_url, banner_position, banner_animation, card_theme, accent_color,
                    created_at, updated_at
             FROM public_cards WHERE id = ?'
        );
        $stmt->execute([$cleanSlug]);
        $row = $stmt->fetch();

        if (!$row) {
            arjen_json_response(404, ['error' => 'Business card not found.']);
        }

        $isPublished = !empty($row['is_published']);
        if (!$isPublished) {
            $caller = arjen_resolve_authenticated_user($pdo);
            if ($caller === null || $caller['uid'] !== (string) $row['owner_id']) {
                arjen_json_response(404, ['error' => 'Business card not found.']);
            }
        }

        $validThemes = ['classic-blue', 'deep-navy', 'emerald-corporate', 'slate-minimal'];
        $bannerVal = trim((string) ($row['banner_url'] ?? ''));

        arjen_json_response(200, [
            'id' => (string) $row['id'],
            'ownerId' => (string) $row['owner_id'],
            'isPublished' => $isPublished,
            'fullName' => (string) ($row['full_name'] ?? ''),
            'jobTitle' => (string) ($row['job_title'] ?? ''),
            'department' => (string) ($row['department'] ?? ''),
            'company' => (string) ($row['company'] ?? ''),
            'officeLocation' => (string) ($row['office_location'] ?? ''),
            'email' => (string) ($row['email'] ?? ''),
            'mobilePhone' => (string) ($row['mobile_phone'] ?? ''),
            'workPhone' => (string) ($row['work_phone'] ?? ''),
            'website' => (string) ($row['website'] ?? ''),
            'bio' => (string) ($row['bio'] ?? ''),
            'linkedinUrl' => (string) ($row['linkedin_url'] ?? ''),
            'facebookUrl' => (string) ($row['facebook_url'] ?? ''),
            'viberNumber' => (string) ($row['viber_number'] ?? ''),
            'whatsappNumber' => (string) ($row['whatsapp_number'] ?? ''),
            'avatarUrl' => (string) ($row['avatar_url'] ?? ''),
            'bannerUrl' => $bannerVal !== '' ? $bannerVal : ARJEN_DEFAULT_BANNER_URL,
            'bannerPosition' => arjen_normalize_banner_position($row['banner_position'] ?? null),
            'bannerAnimation' => arjen_normalize_banner_animation($row['banner_animation'] ?? null),
            'cardTheme' => in_array((string) ($row['card_theme'] ?? ''), $validThemes, true)
                ? (string) $row['card_theme']
                : 'classic-blue',
            'accentColor' => (string) ($row['accent_color'] ?? '#0054A6'),
            'createdAt' => (string) ($row['created_at'] ?? arjen_iso_now()),
            'updatedAt' => (string) ($row['updated_at'] ?? arjen_iso_now()),
        ]);
    }

    arjen_json_response(404, ['error' => 'Public endpoint not found.']);
}
