<?php
declare(strict_types=1);

define('ARJEN_API_ENTRY', true);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/security.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/totp.php';
require_once __DIR__ . '/workspace.php';

try {
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    $rawUri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
    $path = (string) (parse_url($rawUri, PHP_URL_PATH) ?: '/');

    // Strip everything up to /api (handles root domain or subdirectory installs cleanly)
    $apiPos = strpos($path, '/api');
    $routePath = $apiPos !== false ? substr($path, $apiPos + 4) : $path;
    $routePath = '/' . ltrim($routePath, '/');
    if (str_starts_with($routePath, '/index.php')) {
        $routePath = substr($routePath, 10) ?: '/';
    }

    if ($method === 'GET' && $routePath === '/health') {
        arjen_get_pdo();
        arjen_json_response(200, [
            'status' => 'ok',
            'runtime' => 'php',
            'database' => arjen_db_driver(),
        ]);
    }

    $body = [];
    if (in_array($method, ['POST', 'PUT', 'PATCH'], true)) {
        $rawBody = file_get_contents('php://input');
        if (is_string($rawBody) && trim($rawBody) !== '') {
            if (strlen($rawBody) > 2 * 1024 * 1024) {
                arjen_json_response(413, ['error' => 'Request body too large.']);
            }
            $decoded = json_decode($rawBody, true);
            if (!is_array($decoded)) {
                arjen_json_response(400, ['error' => 'Invalid JSON request body.']);
            }
            $body = $decoded;
        }
    }

    $pdo = arjen_get_pdo();

    if (str_starts_with($routePath, '/auth/totp')) {
        $sub = substr($routePath, strlen('/auth/totp'));
        arjen_handle_totp_route($pdo, $method, $sub === '' ? '/' : $sub, $body);
    }

    if (str_starts_with($routePath, '/auth')) {
        $sub = substr($routePath, strlen('/auth'));
        arjen_handle_auth_route($pdo, $method, $sub === '' ? '/' : $sub, $body);
    }

    if (str_starts_with($routePath, '/workspace')) {
        $sub = substr($routePath, strlen('/workspace'));
        arjen_handle_workspace_route($pdo, $method, $sub === '' ? '/' : $sub, $body);
    }

    if (str_starts_with($routePath, '/public')) {
        $sub = substr($routePath, strlen('/public'));
        arjen_handle_public_route($pdo, $method, $sub === '' ? '/' : $sub);
    }

    arjen_json_response(404, ['error' => 'API endpoint not found.']);
} catch (Throwable $e) {
    arjen_json_response(500, [
        'error' => 'Server error while processing request.',
    ]);
}
