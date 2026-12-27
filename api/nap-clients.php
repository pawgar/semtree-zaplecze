<?php
/**
 * NAP: dane firm klientów.
 * GET             lista ze stanem | ?id=X pełne dane | ?action=export CSV
 * POST {action}   save, fetch (strona klienta), krs | multipart action=import (plik CSV)
 */
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../includes/nap.php';
require_once __DIR__ . '/../includes/nap_fetch.php';
require_once __DIR__ . '/../includes/nap_krs.php';
header('Content-Type: application/json');
requireLoginApi();
$user = ['id' => (int)$_SESSION['user_id'], 'name' => (string)$_SESSION['username']];
session_write_close();   // pobieranie trwa kilkadziesiąt sekund i nie może blokować reszty panelu
getDb()->enableExceptions(true);
set_time_limit(180);

function napClientJson(int $id): array {
    $client = napClient($id);
    $row = napRow($id);
    $data = [];
    foreach (NAP_FIELDS as $f => $_) $data[$f] = (string)($row[$f] ?? '');
    return ['client' => $client, 'data' => $data, 'version' => (int)($row['version'] ?? 0),
        'sources' => (object)napDecode($row['sources'] ?? null), 'proposal' => napDecode($row['proposal'] ?? null) ?: null,
        'approved_at' => $row['approved_at'] ?? null, 'approved_by_name' => $row['approved_by_name'] ?? '',
        'updated_at' => $row['updated_at'] ?? null, 'updated_by' => $row['updated_by'] ?? ''] + napState($row);
}

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (($_GET['action'] ?? '') === 'export') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="nap-klienci-' . date('Y-m-d') . '.csv"');
            echo napCsvExport();
            exit;
        }
        if (isset($_GET['id'])) { echo json_encode(napClientJson((int)$_GET['id'])); exit; }
        $list = [];
        foreach (napClientList() as $r) {
            $list[] = ['id' => $r['id'], 'client_name' => $r['client_name'], 'domain' => $r['domain'], 'name' => (string)$r['name'], 'nip' => (string)$r['nip'],
                'krs' => (string)$r['krs'], 'city' => (string)$r['city'], 'phone' => (string)$r['phone'], 'state' => $r['state'], 'missing' => $r['missing'],
                'proposal_count' => count(napDecode($r['proposal'])['fields'] ?? []),
                'approved_at' => $r['state'] === 'gotowe' ? $r['approved_at'] : null, 'approved_by_name' => $r['state'] === 'gotowe' ? $r['approved_by_name'] : ''];
        }
        echo json_encode(['clients' => $list]);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new NapException('Method not allowed', 405);

    if (($_POST['action'] ?? '') === 'import') {
        $file = $_FILES['file'] ?? null;
        if (!$file || $file['error'] !== UPLOAD_ERR_OK) throw new NapException('Nie udało się wczytać pliku.');
        if ($file['size'] > 5 * 1024 * 1024) throw new NapException('Plik CSV jest za duży (limit 5 MB).');
        echo json_encode(napCsvImport((string)file_get_contents($file['tmp_name']), $user, !empty($_POST['apply']), !empty($_POST['overwrite'])));
        exit;
    }

    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $id = (int)($in['id'] ?? 0);
    switch ($in['action'] ?? '') {
        case 'save':
            napSave($id, (array)($in['data'] ?? []), (int)($in['version'] ?? 0), $user, !empty($in['approve']), (array)($in['rejected'] ?? []));
            echo json_encode(napClientJson($id));
            break;
        case 'fetch':
            echo json_encode(['result' => napFetchClient($id, $user)] + napClientJson($id));
            break;
        case 'krs':
            napClient($id);
            echo json_encode(['result' => napKrsClient($id, (string)($in['krs'] ?? ''), $user)] + napClientJson($id));
            break;
        default:
            throw new NapException('Nieznana akcja.');
    }
} catch (NapException $e) {
    http_response_code($e->status);
    echo json_encode(['error' => $e->getMessage(), 'errors' => (object)$e->errors]);
} catch (NapFetchException | ClaudeApiException $e) {
    http_response_code(502);
    echo json_encode(['error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('nap-clients: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Błąd serwera. Spróbuj ponownie.']);
}
