<?php
/**
 * NAP: katalogi firm. GET = lista; POST {action}: sync, status, add, update, delete, env-path.
 */
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../includes/nap_catalogs.php';
require_once __DIR__ . '/../includes/wp_api.php';
header('Content-Type: application/json');
requireLoginApi();
$isAdmin = isAdmin();
session_write_close();   // wolna baza katalogów nie może blokować pozostałych żądań tej sesji
$db = getDb();
$db->enableExceptions(true);

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        echo json_encode(['sites' => napSiteList(), 'env_path' => $isAdmin ? napEnvPath() : null]);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new NapException('Method not allowed', 405);

    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $id = (int)($in['id'] ?? 0);
    $site = null;
    if (in_array($in['action'] ?? '', ['status', 'update', 'delete'], true)) {
        $stmt = $db->prepare('SELECT * FROM nap_sites WHERE id = :id');
        $stmt->bindValue(':id', $id, SQLITE3_INTEGER);
        $site = $stmt->execute()->fetchArray(SQLITE3_ASSOC);
        if (!$site) throw new NapException('Nie ma takiego katalogu.', 404);
    }

    switch ($in['action'] ?? '') {
        case 'sync':
            echo json_encode(napSyncSites());
            break;
        case 'status':
            $code = WpApi::getHttpStatus('https://' . $site['domain'] . '/');
            $stmt = $db->prepare("UPDATE nap_sites SET http_status = :c, last_status_check = datetime('now') WHERE id = :id");
            $stmt->bindValue(':c', $code, SQLITE3_INTEGER);
            $stmt->bindValue(':id', $id, SQLITE3_INTEGER);
            $stmt->execute();
            echo json_encode(['id' => $id, 'http_status' => $code, 'last_status_check' => gmdate('Y-m-d H:i:s')]);
            break;
        case 'add':
            echo json_encode(['success' => true, 'id' => napAddSite((string)($in['domain'] ?? ''), $in['style_profile'] ?? '')]);
            break;
        case 'update':
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '' || mb_strlen($name) > 120) throw new NapException('Podaj nazwę katalogu (do 120 znaków).');
            $stmt = $db->prepare('UPDATE nap_sites SET name = :n, style_profile = :s, enabled = :e WHERE id = :id');
            $stmt->bindValue(':n', $name, SQLITE3_TEXT);
            $stmt->bindValue(':s', napStyleClean($in['style_profile'] ?? ''), SQLITE3_TEXT);
            $stmt->bindValue(':e', empty($in['enabled']) ? 0 : 1, SQLITE3_INTEGER);
            $stmt->bindValue(':id', $id, SQLITE3_INTEGER);
            $stmt->execute();
            echo json_encode(['success' => true]);
            break;
        case 'delete':
            napDeleteSite($id);
            echo json_encode(['success' => true]);
            break;
        case 'env-path':
            if (!$isAdmin) throw new NapException('Ścieżkę zmienia tylko administrator.', 403);
            $path = trim((string)($in['path'] ?? ''));
            if ($path !== '' && basename(str_replace('\\', '/', $path)) !== '.env') throw new NapException('Ścieżka musi wskazywać plik .env.');
            $stmt = $db->prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('nap_env_path', :v)");
            $stmt->bindValue(':v', $path, SQLITE3_TEXT);
            $stmt->execute();
            echo json_encode(['success' => true, 'env_path' => napEnvPath()]);
            break;
        default:
            throw new NapException('Nieznana akcja.');
    }
} catch (NapCatalogDbException $e) {
    http_response_code(503);
    echo json_encode(['error' => $e->getMessage(), 'catalog_db' => false]);
} catch (NapException $e) {
    http_response_code($e->status);
    echo json_encode(['error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('nap-sites: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Błąd serwera. Spróbuj ponownie.']);
}
