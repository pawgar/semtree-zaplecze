<?php
/**
 * NAP: wpisy klientów w katalogach.
 * GET   lista klient × katalog | ?client=X&site=Y jeden wpis | ?wizard=X katalogi i szkice klienta | ?action=export CSV
 * POST {action}: refresh, generate, check, publish, update, update-all, retry, remove, delete-draft, rebuild
 */
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../includes/nap_entries.php';
header('Content-Type: application/json');
requireLoginApi();
$user = ['id' => (int)$_SESSION['user_id'], 'name' => (string)$_SESSION['username']];
session_write_close();   // generowanie trwa kilkanaście sekund i nie może blokować reszty panelu
getDb()->enableExceptions(true);
set_time_limit(180);

/** Wpis z wynikiem kontroli. $text/$anchor: wersja z formularza zamiast zapisanej. */
function napEntryJson(int $clientId, int $siteId, ?string $text = null, ?string $anchor = null): array {
    $site = napSite($siteId);
    $e = napEntry($clientId, $siteId);
    $row = napRow($clientId);
    $text ??= (string)($e['description'] ?? '');
    $anchor ??= (string)($e['anchor'] ?? '');
    if ($anchor === '' && $row) $anchor = napDefaultAnchors($row, napRotation($clientId, $siteId))[1];
    [$cell, $label] = $e ? napCell($e) : ['brak', 'Brak wpisu'];
    return ['site_id' => $siteId, 'site_name' => $site['name'], 'domain' => $site['domain'], 'enabled' => (int)$site['enabled'], 'cell' => $cell, 'label' => $label,
        'in_catalog' => napInCatalog($e), 'in_flight' => napInFlight($e), 'status' => $e['status'] ?? null, 'job_state' => $e['job_state'] ?? null, 'job_action' => $e['job_action'] ?? null,
        'description' => $text, 'anchor' => $anchor, 'check' => $row && $text !== '' ? napCheckDescription($text, $anchor, $row, napOtherDescriptions($clientId, $siteId)) : null,
        'url' => $e['entry_url'] ?? null, 'entry_error' => $e['error_message'] ?? null, 'target_url' => $e['target_url'] ?? '', 'outdated' => $e && $e['status'] === 'published' ? napOutdatedFields($e, $row) : [],
        'published_at' => $e['published_at'] ?? null, 'adopted' => (int)($e['adopted'] ?? 0), 'sent_at' => $e['sent_at'] ?? null, 'updated_by' => $e['updated_by'] ?? '',
        'suggested_link' => $row ? napDefaultAnchors($row, napRotation($clientId, $siteId))[0] : ''];
}

/** Karty bez linku. null i komunikat, gdy baza katalogów nie odpowiada. */
function napCardsOrNull(array $rows, string &$error): ?array {
    if ($error !== '') return null;   // przed chwilą nie odpowiedziała, drugie czekanie nic nie da
    try { return napCardsWithoutLink($rows); } catch (NapCatalogDbException $e) { $error = $e->getMessage(); return null; }
}

$error = '';
$ids = fn(string $k): array => array_map('intval', array_filter(explode(',', (string)($_GET[$k] ?? '')), 'ctype_digit'));

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (($_GET['action'] ?? '') === 'export') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="nap-linki-' . date('Y-m-d') . '.csv"');
            echo napCoverageCsv($ids('clients'), $ids('sites'), napCardsOrNull(napClientList(), $error));
        } elseif (isset($_GET['wizard'])) {
            $id = (int)$_GET['wizard'];
            $client = napClient($id);
            $entries = array_map(fn($s) => napEntryJson($id, (int)$s['id']), napSiteList());
            $row = napRow($id);
            $cards = $row ? napCardsOrNull([$row], $error) : [];
            foreach ($entries as &$e) $e['card'] = !$e['in_catalog'] && !$e['in_flight'] ? $cards[$id][$e['site_id']] ?? null : null;
            unset($e);
            echo json_encode(['client' => $client, 'cards_checked' => $cards !== null, 'ready' => napClientIsReady($id), 'missing' => napState(napRow($id))['missing'], 'facts_length' => mb_strlen((string)(napRow($id)['facts'] ?? '')), 'entries' => $entries]);
        } elseif (isset($_GET['client'], $_GET['site'])) {
            echo json_encode(napEntryJson((int)$_GET['client'], (int)$_GET['site']) + ['ready' => napClientIsReady((int)$_GET['client'])]);
        } else {
            echo json_encode(napCoverage());
        }
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new NapException('Method not allowed', 405);

    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $client = (int)($in['client_id'] ?? 0);
    $site = (int)($in['site_id'] ?? 0);
    $items = array_values(array_filter((array)($in['items'] ?? []), 'is_array'));
    switch ($in['action'] ?? '') {
        case 'refresh':
            // Baza katalogów niedostępna: zapisane stany i tak są zwracane, z komunikatem
            try { napRefreshEntries(); } catch (NapCatalogDbException $e) { $error = $e->getMessage(); }
            $cards = napCardsOrNull(napClientList(), $error);
            echo json_encode(napCoverage($cards) + ['catalog_error' => $error]);
            break;
        case 'generate':
            napGenerateEntry($client, $site, $user);
            echo json_encode(napEntryJson($client, $site));
            break;
        case 'check':
            napClient($client);
            $text = napCleanDescription($in['text'] ?? '');
            $anchor = napCleanDescription($in['anchor'] ?? '');
            if (mb_strlen($text) > 5000 || mb_strlen($anchor) > 500) throw new NapException('Tekst jest za długi.');
            $saved = napSaveDraft($client, $site, $text, $anchor, $user);
            echo json_encode(napEntryJson($client, $site, $text, $anchor) + ['saved' => $saved]);
            break;
        case 'publish':
        case 'update':
            echo json_encode(['results' => napSendMany($client, $items, 'upsert', $user, $in['action'] === 'update')]);
            break;
        case 'update-all':
            echo json_encode(['results' => napUpdateOutdated($client, $user)]);
            break;
        case 'retry':
            $e = napEntry($client, $site);
            if (!$e || !in_array($e['job_state'], ['failed', 'build_failed', 'superseded'], true)) throw new NapException('Ten wpis nie wymaga ponowienia.', 409);
            echo json_encode(['results' => napSendMany($client, [['site_id' => $site]], (string)$e['job_action'], $user, true)]);
            break;
        case 'remove':
            echo json_encode(['results' => napSendMany($client, $items, 'remove', $user)]);
            break;
        case 'delete-draft':
            napDeleteDraft($client, $site);
            echo json_encode(['success' => true]);
            break;
        case 'rebuild':
            echo json_encode(napRebuildEntries());
            break;
        default:
            throw new NapException('Nieznana akcja.');
    }
} catch (NapCatalogDbException $e) {
    http_response_code(503);
    echo json_encode(['error' => $e->getMessage() . (($in['action'] ?? '') === 'rebuild' ? '' : ' Nic nie zostało wysłane.'), 'catalog_db' => false]);
} catch (NapException $e) {
    http_response_code($e->status);
    echo json_encode(['error' => $e->getMessage(), 'errors' => $e->errors]);
} catch (ClaudeApiException $e) {
    http_response_code(502);
    echo json_encode(['error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('nap-entries: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Błąd serwera. Spróbuj ponownie.']);
}
