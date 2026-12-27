<?php
/**
 * NAP: wpisy klientów w katalogach. Szkice, wysyłka do kolejki `jobs` silnika, odczyt wyników, widok „Gdzie jest link”.
 *
 * Do bazy katalogów panel zapisuje wyłącznie INSERT do `jobs` (client_upsert, client_remove).
 *
 * Wiersz nap_entries ma dwa niezależne stany:
 *   status     co widać w katalogu: draft (nie ma wpisu), published (jest), removed (był, usunięty)
 *   job_state  ostatnie zlecenie: sending, queued, saved, live, build_failed, superseded, failed
 * Nieudana aktualizacja nie zmienia więc tego, że wpis dalej jest w katalogu.
 *
 * Zapis idzie do dwóch baz bez wspólnej transakcji. Kolejność: SQLite „sending” z losowym request_id, INSERT do jobs
 * z tym samym request_id w payloadzie, SQLite „queued” z numerem zadania. Przerwanie w dowolnym miejscu rozstrzyga
 * napRefreshEntries(), a utratę całego wiersza napRebuildEntries().
 */
require_once __DIR__ . '/nap_catalogs.php';
require_once __DIR__ . '/nap_descriptions.php';

const NAP_IN_FLIGHT = ['sending', 'queued', 'saved'];
const NAP_SENDING_TIMEOUT = 120;   // po tylu sekundach brak zadania w kolejce znaczy, że nie zostało wysłane

// ── Odczyt ──────────────────────────────────────────────────

function napEntry(int $clientId, int $siteId): ?array {
    $stmt = getDb()->prepare('SELECT * FROM nap_entries WHERE client_id = :c AND nap_site_id = :s');
    $stmt->bindValue(':c', $clientId, SQLITE3_INTEGER);
    $stmt->bindValue(':s', $siteId, SQLITE3_INTEGER);
    return $stmt->execute()->fetchArray(SQLITE3_ASSOC) ?: null;
}

function napSite(int $id): array {
    $stmt = getDb()->prepare('SELECT * FROM nap_sites WHERE id = :id');
    $stmt->bindValue(':id', $id, SQLITE3_INTEGER);
    $row = $stmt->execute()->fetchArray(SQLITE3_ASSOC);
    if (!$row) throw new NapException('Nie ma takiego katalogu.', 404);
    return $row;
}

function napInFlight(?array $e): bool { return $e !== null && in_array($e['job_state'], NAP_IN_FLIGHT, true); }

/** Czy silnik ma (albo za chwilę może mieć) wpis: wtedy usunąć go może tylko zadanie client_remove. */
function napInCatalog(?array $e): bool {
    return $e !== null && ($e['status'] === 'published' || ($e['job_action'] === 'upsert' && in_array($e['job_state'], ['sending', 'queued', 'saved', 'build_failed'], true)));
}

/** Zapis wybranych kolumn. $requestId chroni przed nadpisaniem nowszego zlecenia wynikiem starszego. */
function napUpdateEntry(int $id, array $set, ?string $requestId = null): bool {
    $db = getDb();
    $set['updated_at'] = gmdate('Y-m-d H:i:s');
    $stmt = $db->prepare('UPDATE nap_entries SET ' . implode(', ', array_map(fn($c) => "$c = :$c", array_keys($set))) . ' WHERE id = :_id' . ($requestId !== null ? ' AND request_id = :_rid' : ''));
    foreach ($set as $c => $v) $stmt->bindValue(":$c", $v, $v === null ? SQLITE3_NULL : (is_int($v) ? SQLITE3_INTEGER : SQLITE3_TEXT));
    $stmt->bindValue(':_id', $id, SQLITE3_INTEGER);
    if ($requestId !== null) $stmt->bindValue(':_rid', $requestId, SQLITE3_TEXT);
    $stmt->execute();
    return $db->changes() === 1;
}

/** Dane firmy, które trafiają do katalogu: wszystkie pola poza faktami (te służą tylko do pisania opisów). */
function napSnapshot(array $row): array {
    $out = [];
    foreach (NAP_FIELDS as $f => $_) if ($f !== 'facts') $out[$f] = (string)($row[$f] ?? '');
    return $out;
}

/** Etykiety pól, które zmieniły się od publikacji wpisu. */
function napOutdatedFields(array $entry, ?array $row): array {
    $snap = napDecode($entry['nap_snapshot'] ?? null);
    if (!$snap || !$row) return [];
    $out = [];
    foreach (napSnapshot($row) as $f => $v) if ((string)($snap[$f] ?? '') !== $v) $out[] = NAP_FIELDS[$f];
    return $out;
}

/** Opisy, do których nowy tekst nie może być podobny: pozostałe opisy klienta i opisy innych klientów w tym katalogu. */
function napOtherDescriptions(int $clientId, int $siteId): array {
    $stmt = getDb()->prepare("SELECT e.client_id, e.description, s.name AS site_name, c.name AS client_name, e.nap_snapshot
        FROM nap_entries e JOIN nap_sites s ON s.id = e.nap_site_id LEFT JOIN clients c ON c.id = e.client_id
        WHERE e.description <> '' AND e.status <> 'removed'
          AND ((e.client_id = :c AND e.nap_site_id <> :s) OR (e.client_id <> :c AND e.nap_site_id = :s AND (e.status = 'published' OR e.job_state IN ('sending', 'queued', 'saved', 'build_failed'))))");
    $stmt->bindValue(':c', $clientId, SQLITE3_INTEGER);
    $stmt->bindValue(':s', $siteId, SQLITE3_INTEGER);
    $res = $stmt->execute();
    $out = [];
    while ($r = $res->fetchArray(SQLITE3_ASSOC)) {
        $own = (int)$r['client_id'] === $clientId;
        $out[] = ['own' => $own, 'text' => $r['description'],
            'label' => $own ? 'opis tego klienta w katalogu ' . $r['site_name'] : 'opis klienta ' . ($r['client_name'] ?? napDecode($r['nap_snapshot'])['name'] ?? $r['client_id']) . ' w tym katalogu'];
    }
    return $out;
}

/** Numer kolejny katalogu przesunięty o id klienta: od niego zależy domyślny anchor. */
function napRotation(int $clientId, int $siteId): int {
    $stmt = getDb()->prepare('SELECT COUNT(*) AS n FROM nap_sites WHERE id < :s');
    $stmt->bindValue(':s', $siteId, SQLITE3_INTEGER);
    return $clientId + (int)$stmt->execute()->fetchArray(SQLITE3_ASSOC)['n'];
}

function napRequireReady(int $clientId): array {
    napClient($clientId);
    if (!napClientIsReady($clientId)) throw new NapException('Dane klienta nie są zatwierdzone. Uzupełnij i zatwierdź je w zakładce „Dane klientów”.', 409);
    return napRow($clientId);
}

// ── Szkice ──────────────────────────────────────────────────

/** Zapisuje szkic opisu. Wpisu już obecnego w katalogu ani wysyłanego nie rusza: jego opis zmienia dopiero wysłanie aktualizacji. */
function napSaveDraft(int $clientId, int $siteId, string $text, string $anchor, array $user): bool {
    return napTransaction(function () use ($clientId, $siteId, $text, $anchor, $user) {
        $e = napEntry($clientId, $siteId);
        if (napInCatalog($e) || napInFlight($e)) return false;
        if (!$e && $text === '') return false;
        $db = getDb();
        if (!$e) {
            $stmt = $db->prepare('INSERT INTO nap_entries (client_id, nap_site_id) VALUES (:c, :s)');
            $stmt->bindValue(':c', $clientId, SQLITE3_INTEGER);
            $stmt->bindValue(':s', $siteId, SQLITE3_INTEGER);
            $stmt->execute();
            $e = ['id' => $db->lastInsertRowID(), 'status' => 'draft'];
        }
        $set = ['description' => $text, 'anchor' => $anchor, 'updated_by' => (string)$user['name']];
        if ($e['status'] === 'removed') $set += ['status' => 'draft', 'job_state' => null, 'job_action' => null, 'error_message' => null];
        return napUpdateEntry((int)$e['id'], $set);
    });
}

function napDeleteDraft(int $clientId, int $siteId): void {
    napTransaction(function () use ($clientId, $siteId) {
        $e = napEntry($clientId, $siteId);
        if (!$e) return;
        if (napInCatalog($e) || napInFlight($e)) throw new NapException('Ten wpis jest w katalogu. Usuń go stamtąd.', 409);
        getDb()->exec('DELETE FROM nap_entries WHERE id = ' . (int)$e['id']);
    });
}

/** Generuje opis dla jednego katalogu i zapisuje go jako szkic. */
function napGenerateEntry(int $clientId, int $siteId, array $user, ?callable $ask = null): array {
    $row = napRequireReady($clientId);
    $site = napSite($siteId);
    $others = napOtherDescriptions($clientId, $siteId);
    [$anchor, $fieldAnchor] = napDefaultAnchors($row, napRotation($clientId, $siteId));
    $previous = array_slice(array_column(array_filter($others, fn($o) => $o['own']), 'text'), -8);
    $r = napGenerateDescription($row, $site, $anchor, $fieldAnchor, $previous, $others, $ask);
    napSaveDraft($clientId, $siteId, $r['description'], $fieldAnchor, $user);
    return $r + ['anchor' => $fieldAnchor];
}

// ── Wysyłka ─────────────────────────────────────────────────

/** Id serwisów w bazie katalogów i pewność, że silnik zna zadania klientów. @return array [domena => id] */
function napRemoteSiteIds(PDO $pdo): array {
    try {
        $ids = $pdo->query('SELECT domain, id FROM sites')->fetchAll(PDO::FETCH_KEY_PAIR);
    } catch (Throwable $e) {
        error_log('NAP: odczyt sites, kod ' . $e->getCode());
        throw new NapCatalogDbException('Połączono z bazą katalogów, ale nie udało się odczytać listy serwisów.');
    }
    try {
        $pdo->query('SELECT result FROM jobs LIMIT 1')->fetchAll();
    } catch (Throwable $e) {
        throw new NapCatalogDbException('Silnik katalogów nie obsługuje jeszcze wpisów klientów (brak migracji 004).');
    }
    return array_change_key_case($ids, CASE_LOWER);
}

function napEntryHash(array $sent): string {
    return sha1(json_encode([$sent['nap'], $sent['description'], $sent['anchor'], $sent['target_url']], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
}

function napJobPayload(int $clientId, string $action, string $requestId, ?array $sent): array {
    // request_id nie należy do kontraktu, silnik pomija nieznane pola. Panel rozpoznaje po nim swoje zadanie.
    $p = ['client_ref' => (string)$clientId, 'request_id' => $requestId];
    if ($action === 'remove') return $p;
    $company = $sent['nap'];
    unset($company['target_url']);
    return $p + ['company' => $company, 'description' => $sent['description'], 'link' => ['url' => $sent['target_url'], 'anchor' => $sent['anchor'], 'rel' => 'dofollow']];
}

/**
 * Zleca dodanie, aktualizację albo usunięcie wpisu.
 *
 * @param string $action upsert | remove
 * @param array $opts text, anchor (domyślnie zapisane przy wpisie), update (zgoda na zmianę istniejącego wpisu)
 * @return array{result:string, job_id?:int} result: queued | unchanged (nic nie wysłano, wpis jest aktualny) | removed (był tylko szkic)
 */
function napSendEntry(PDO $pdo, array $remoteIds, int $clientId, int $siteId, string $action, array $user, array $opts = []): array {
    $site = napSite($siteId);
    $remoteId = $remoteIds[$site['domain']] ?? null;
    if (!$remoteId) throw new NapException("Katalogu {$site['domain']} nie ma w bazie katalogów.", 409);
    $requestId = bin2hex(random_bytes(12));

    // Sprawdzenie i rezerwacja w jednej transakcji: drugie kliknięcie zobaczy już stan „sending”
    $plan = napTransaction(function () use ($clientId, $siteId, $site, $action, $user, $opts, $requestId) {
        $e = napEntry($clientId, $siteId);
        if (napInFlight($e)) throw new NapException('Poprzednie zlecenie dla tego wpisu jest jeszcze w toku. Poczekaj na jego wynik.', 409);
        $sent = null;
        if ($action === 'remove') {
            if (!napInCatalog($e)) throw new NapException('Klient nie ma wpisu w tym katalogu.', 409);
        } else {
            $row = napRequireReady($clientId);
            if (napInCatalog($e)) {
                if (empty($opts['update'])) throw new NapException('Klient ma już wpis w tym katalogu. Możesz go zaktualizować.', 409);
            } elseif (!$site['enabled']) throw new NapException('Ten katalog jest wyłączony.', 409);
            $text = napCleanDescription($opts['text'] ?? $e['description'] ?? '');
            $anchor = napCleanDescription($opts['anchor'] ?? $e['anchor'] ?? '');
            $check = napCheckDescription($text, $anchor, $row, napOtherDescriptions($clientId, $siteId));
            if ($check['errors']) throw new NapException(implode(' ', $check['errors']), 422, $check['errors']);
            $sent = ['nap' => napSnapshot($row), 'description' => $text, 'anchor' => $anchor, 'target_url' => $row['target_url']];
            $sent['hash'] = napEntryHash($sent);
            if ($e && $e['status'] === 'published' && $e['job_state'] === 'live' && $e['live_hash'] === $sent['hash']) return ['unchanged' => true];
        }
        if (!$e) {
            $stmt = getDb()->prepare('INSERT INTO nap_entries (client_id, nap_site_id) VALUES (:c, :s)');
            $stmt->bindValue(':c', $clientId, SQLITE3_INTEGER);
            $stmt->bindValue(':s', $siteId, SQLITE3_INTEGER);
            $stmt->execute();
            $e = ['id' => getDb()->lastInsertRowID(), 'status' => 'draft'];
        }
        $set = ['job_state' => 'sending', 'job_action' => $action, 'request_id' => $requestId, 'job_id' => null, 'error_message' => null, 'sent_at' => gmdate('Y-m-d H:i:s'), 'updated_by' => (string)$user['name'],
            'sent' => $sent ? json_encode($sent, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null];
        if ($sent) $set += ['description' => $sent['description'], 'anchor' => $sent['anchor'], 'target_url' => $sent['target_url']];
        if ($e['status'] === 'removed') $set['status'] = 'draft';
        napUpdateEntry((int)$e['id'], $set);
        return ['id' => (int)$e['id'], 'sent' => $sent];
    });
    if (!empty($plan['unchanged'])) return ['result' => 'unchanged'];

    try {
        $stmt = $pdo->prepare('INSERT INTO jobs (site_id, type, payload) VALUES (?, ?, ?)');
        $stmt->execute([(int)$remoteId, "client_$action", json_encode(napJobPayload($clientId, $action, $requestId, $plan['sent']), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        $jobId = (int)$pdo->lastInsertId();
    } catch (Throwable $e) {
        // Zerwane połączenie nie mówi, czy wiersz powstał. Zostaje „sending”, rozstrzygnie to napRefreshEntries() po request_id
        error_log('NAP: zapis zadania nieudany, kod ' . $e->getCode());
        throw new NapCatalogDbException('Nie udało się potwierdzić zapisania zlecenia. Panel sam sprawdzi, czy dotarło, i pokaże wynik przy wpisie.');
    }
    napUpdateEntry($plan['id'], ['job_state' => 'queued', 'job_id' => $jobId], $requestId);
    return ['result' => 'queued', 'job_id' => $jobId];
}

/**
 * Wysyła wiele wpisów klienta. Błąd jednego nie zatrzymuje pozostałych; brak bazy przerywa wszystko.
 * @param array $items [['site_id' => int, 'text' => ?string, 'anchor' => ?string]]
 * @return array [['site_id', 'result', 'error'?, 'errors'?]]
 */
function napSendMany(int $clientId, array $items, string $action, array $user, bool $update = false, ?PDO $pdo = null): array {
    if (!$items) throw new NapException('Nie wybrano żadnego katalogu.');
    if ($action === 'upsert') napRequireReady($clientId);
    $pdo ??= napCatalogDb();   // przed jakimkolwiek zapisem w panelu: niedostępna baza niczego nie zmienia
    $ids = napRemoteSiteIds($pdo);
    $out = [];
    foreach ($items as $it) {
        $siteId = (int)($it['site_id'] ?? 0);
        $opts = ['update' => $update];
        foreach (['text', 'anchor'] as $k) if (isset($it[$k])) $opts[$k] = (string)$it[$k];
        try {
            $out[] = ['site_id' => $siteId] + napSendEntry($pdo, $ids, $clientId, $siteId, $action, $user, $opts);
        } catch (NapException $e) {
            $out[] = ['site_id' => $siteId, 'result' => 'error', 'error' => $e->getMessage(), 'errors' => $e->errors];
        } catch (NapCatalogDbException $e) {
            $out[] = ['site_id' => $siteId, 'result' => 'error', 'error' => $e->getMessage()];
        }
    }
    return $out;
}

/** Anchor zbudowany ze starej nazwy lub starego adresu zamienia na odpowiednik z nowych danych. */
function napRefreshAnchor(string $anchor, array $old, array $row): string {
    $map = [napTargetHost($old) => napTargetHost($row), 'www.' . napTargetHost($old) => 'www.' . napTargetHost($row), napShortName($old) => napShortName($row), (string)($old['name'] ?? '') => (string)$row['name']];
    foreach ($map as $from => $to) if ($from !== '' && $to !== '' && mb_strtolower($anchor) === mb_strtolower($from)) return $to;
    return $anchor;
}

/** Po zmianie danych klienta: wysyła wszystkie jego nieaktualne wpisy z dotychczasowymi opisami. */
function napUpdateOutdated(int $clientId, array $user, ?PDO $pdo = null): array {
    $row = napRequireReady($clientId);
    $res = getDb()->query("SELECT * FROM nap_entries WHERE client_id = $clientId AND status = 'published' ORDER BY nap_site_id");
    $items = [];
    while ($e = $res->fetchArray(SQLITE3_ASSOC)) {
        if (napInFlight($e) || !napOutdatedFields($e, $row)) continue;
        $old = napDecode($e['nap_snapshot']);
        $items[] = ['site_id' => (int)$e['nap_site_id'], 'anchor' => napRefreshAnchor($e['anchor'], $old, $row),
            'text' => preg_replace_callback(NAP_LINK_RE, fn($m) => '[[link]]' . napRefreshAnchor(trim($m[1]), $old, $row) . '[[/link]]', $e['description'])];
    }
    return $items ? napSendMany($clientId, $items, 'upsert', $user, true, $pdo) : [];
}

// ── Wyniki zadań ────────────────────────────────────────────

/** Zmiany wiersza nap_entries wynikające z wiersza jobs (stany: pkt 2 kontraktu). Bez zapisu. */
function napApplyJob(array $e, array $job): array {
    $r = napDecode($job['result'] ?? null);
    $upsert = $e['job_action'] === 'upsert';
    $set = ['job_id' => (int)$job['id']];
    if (in_array($job['status'], ['pending', 'running'], true)) return $set + ['job_state' => 'queued'];
    if ($job['status'] === 'failed') {
        // Usuwanie wpisu, którego w katalogu nie ma: cel jest osiągnięty
        if (!$upsert && ($r['errors'][0]['field'] ?? '') === 'client_ref') return $set + ['job_state' => 'live', 'status' => 'removed', 'error_message' => null];
        return $set + ['job_state' => 'failed', 'error_message' => trim((string)($job['error'] ?? '')) ?: 'Katalog odrzucił zlecenie bez podania powodu.'];
    }
    if (!empty($r['url'])) $set['entry_url'] = (string)$r['url'];
    $sent = napDecode($e['sent'] ?? null);
    // Wpis istniał, zanim panel cokolwiek tu opublikował: przejęta karta, zwykle z importu KRS
    if ($upsert && ($r['created'] ?? null) === false && ($e['entry_url'] ?? '') === '' && $e['status'] !== 'published') $set['adopted'] = 1;
    if ($upsert && $sent) $set['nap_snapshot'] = json_encode($sent['nap'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    switch ($r['state'] ?? '') {
        case 'live':
            return $set + ['job_state' => 'live', 'error_message' => null] + ($upsert
                ? ['status' => 'published', 'published_at' => gmdate('Y-m-d H:i:s'), 'live_hash' => $sent['hash'] ?? null]
                : ['status' => 'removed', 'live_hash' => null, 'adopted' => 0]);
        case 'build_failed':
            return $set + ['job_state' => 'build_failed', 'error_message' => trim((string)($r['build_error'] ?? '')) ?: 'Publikacja katalogu się nie udała.'];
        case 'superseded':
            return $set + ['job_state' => 'superseded', 'live_hash' => null, 'status' => $upsert ? 'removed' : 'published',
                'error_message' => $upsert ? 'Późniejsze zlecenie usunęło ten wpis przed publikacją.' : 'Późniejsze zlecenie przywróciło ten wpis przed usunięciem.'];
    }
    return $set + ['job_state' => 'saved', 'error_message' => null];
}

/**
 * Odczytuje wyniki zadań w toku. build_failed też jest sprawdzany, bo następny udany build publikuje taki wpis bez nowego zlecenia.
 * @return int liczba zmienionych wpisów
 */
function napRefreshEntries(?PDO $pdo = null): int {
    $res = getDb()->query("SELECT * FROM nap_entries WHERE job_state IN ('sending', 'queued', 'saved', 'build_failed')");
    $entries = [];
    while ($r = $res->fetchArray(SQLITE3_ASSOC)) $entries[] = $r;
    if (!$entries) return 0;
    $pdo ??= napCatalogDb();
    $changed = 0;
    try {
        $jobs = [];
        foreach (array_chunk(array_values(array_filter(array_column($entries, 'job_id'))), 200) as $ids) {
            foreach ($pdo->query('SELECT id, status, result, error FROM jobs WHERE id IN (' . implode(',', array_map('intval', $ids)) . ')')->fetchAll(PDO::FETCH_ASSOC) as $j) $jobs[(int)$j['id']] = $j;
        }
        $find = $pdo->prepare("SELECT id, status, result, error FROM jobs WHERE type = ? AND payload LIKE ? ORDER BY id DESC LIMIT 1");
        foreach ($entries as $e) {
            if ($e['job_id']) $job = $jobs[(int)$e['job_id']] ?? null;
            else {
                $find->execute(['client_' . $e['job_action'], '%' . $e['request_id'] . '%']);
                $job = $find->fetch(PDO::FETCH_ASSOC) ?: null;
            }
            if ($job) $set = napApplyJob($e, $job);
            elseif ($e['job_id']) $set = ['job_state' => 'failed', 'error_message' => 'Zlecenia nie ma już w kolejce katalogów. Wyślij je ponownie.'];
            elseif (time() - strtotime($e['sent_at'] . ' UTC') > NAP_SENDING_TIMEOUT) $set = ['job_state' => 'failed', 'error_message' => 'Zlecenie nie dotarło do katalogu. Wyślij je ponownie.'];
            else continue;
            if (!array_filter($set, fn($v, $k) => (string)$e[$k] !== (string)$v, ARRAY_FILTER_USE_BOTH)) continue;
            if (napUpdateEntry((int)$e['id'], $set, (string)$e['request_id'])) $changed++;
        }
    } catch (PDOException $e) {
        error_log('NAP: odczyt jobs, kod ' . $e->getCode());
        throw new NapCatalogDbException('Nie udało się odczytać wyników z bazy katalogów. Spróbuj ponownie za chwilę.');
    }
    return $changed;
}

/**
 * Odtwarza wpisy z historii kolejki katalogów, np. po przywróceniu starszej kopii bazy panelu. Dopisuje brakujące wiersze
 * i nadpisuje te, które nie znają swojego ostatniego zadania. Pozostałych nie rusza.
 */
function napRebuildEntries(?PDO $pdo = null): array {
    $pdo ??= napCatalogDb();
    $domains = array_flip(napRemoteSiteIds($pdo));
    $local = [];
    foreach (napSiteList() as $s) $local[$s['domain']] = (int)$s['id'];
    $state = [];
    $q = $pdo->query("SELECT id, site_id, type, payload, status, result, error, created_at FROM jobs WHERE type IN ('client_upsert', 'client_remove') ORDER BY id");
    while ($j = $q->fetch(PDO::FETCH_ASSOC)) {
        $p = napDecode($j['payload']);
        $siteId = $local[$domains[$j['site_id']] ?? ''] ?? null;
        if (!$siteId || !ctype_digit((string)($p['client_ref'] ?? ''))) continue;   // obcy katalog albo wpis dodany poza panelem
        $key = $p['client_ref'] . ':' . $siteId;
        $e = $state[$key] ?? ['client_id' => (int)$p['client_ref'], 'nap_site_id' => $siteId, 'status' => 'draft', 'sent' => null];
        $e['job_action'] = substr($j['type'], 7);
        $e['request_id'] = (string)($p['request_id'] ?? '');
        $e['error_message'] = null;
        if ($e['job_action'] === 'upsert') {
            $nap = napSnapshot(($p['company'] ?? []) + ['target_url' => $p['link']['url'] ?? '']);
            $sent = ['nap' => $nap, 'description' => (string)($p['description'] ?? ''), 'anchor' => (string)($p['link']['anchor'] ?? ''), 'target_url' => $nap['target_url']];
            $e['sent'] = json_encode($sent + ['hash' => napEntryHash($sent)], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $e = ['description' => $sent['description'], 'anchor' => $sent['anchor'], 'target_url' => $sent['target_url']] + $e;
        }
        $state[$key] = napApplyJob($e, $j) + $e;
    }
    $out = ['added' => 0, 'fixed' => 0];
    foreach ($state as $e) {
        napTransaction(function () use ($e, &$out) {
            $cur = napEntry($e['client_id'], $e['nap_site_id']);
            if ($cur && ((int)$cur['job_id'] >= $e['job_id'] || ($cur['job_state'] === 'sending' && $cur['request_id'] !== $e['request_id']))) return;
            if (!$cur) {
                $stmt = getDb()->prepare('INSERT INTO nap_entries (client_id, nap_site_id) VALUES (:c, :s)');
                $stmt->bindValue(':c', $e['client_id'], SQLITE3_INTEGER);
                $stmt->bindValue(':s', $e['nap_site_id'], SQLITE3_INTEGER);
                $stmt->execute();
            }
            $out[$cur ? 'fixed' : 'added']++;
            napUpdateEntry($cur ? (int)$cur['id'] : getDb()->lastInsertRowID(), $e);
        });
    }
    return $out;
}

// ── Widok „Gdzie jest link” ─────────────────────────────────

/** Stan komórki klient × katalog: brak | szkic | w_trakcie | blad | jest. Etykieta mówi, co dokładnie się dzieje. */
function napCell(array $e): array {
    $remove = $e['job_action'] === 'remove';
    if (napInFlight($e)) {
        $label = $e['job_state'] === 'saved'
            ? ($remove ? 'Usunięte z bazy, czeka na publikację katalogu' : 'Zapisane, czeka na publikację katalogu')
            : ($remove ? 'Usuwanie: w kolejce' : 'W kolejce');
        return ['w_trakcie', $label];
    }
    if ($e['job_state'] === 'failed') return ['blad', $remove ? 'Nie udało się usunąć' : ($e['status'] === 'published' ? 'Aktualizacja odrzucona, w katalogu jest poprzednia wersja' : 'Odrzucone przez katalog')];
    if ($e['job_state'] === 'build_failed') return ['blad', 'Zapisane, ale publikacja katalogu się nie udała'];
    if ($e['status'] === 'published') return ['jest', 'Wpis jest w katalogu'];
    if ($e['status'] === 'draft') return ['szkic', 'Szkic opisu, niewysłany'];
    return ['brak', 'Wpis usunięty'];
}

/**
 * Klienci, katalogi i wpisy do tabeli. Klient usunięty z panelu zostaje na liście, dopóki ma wpisy w katalogach.
 * @param ?array $cards wynik napCardsWithoutLink(); null = nie udało się sprawdzić
 */
function napCoverage(?array $cards = null): array {
    $rows = [];
    $clients = [];
    foreach (napClientList() as $c) {
        $rows[(int)$c['id']] = $c;
        $clients[(int)$c['id']] = ['id' => (int)$c['id'], 'name' => $c['client_name'], 'domain' => $c['domain'], 'state' => $c['state'], 'deleted' => false];
    }
    $entries = [];
    $res = getDb()->query('SELECT * FROM nap_entries ORDER BY client_id, nap_site_id');
    while ($e = $res->fetchArray(SQLITE3_ASSOC)) {
        $cid = (int)$e['client_id'];
        [$cell, $label] = napCell($e);
        if (!isset($clients[$cid])) {
            if (!napInCatalog($e) && !napInFlight($e)) continue;
            $snap = napDecode($e['nap_snapshot'] ?? $e['sent']);
            $snap = $snap['nap'] ?? $snap;
            $clients[$cid] = ['id' => $cid, 'name' => $snap['name'] ?? "Klient $cid", 'domain' => napTargetHost($snap), 'state' => 'brak', 'deleted' => true];
        }
        if (napInCatalog($e) || $cell === 'w_trakcie' || $cell === 'blad') unset($cards[$cid][(int)$e['nap_site_id']]);
        $entries[] = ['client_id' => $cid, 'site_id' => (int)$e['nap_site_id'], 'cell' => $cell, 'label' => $label, 'status' => $e['status'], 'in_catalog' => napInCatalog($e), 'job_state' => $e['job_state'], 'job_action' => $e['job_action'],
            'url' => $e['entry_url'], 'anchor' => $e['anchor'], 'link_anchor' => napDescriptionAnchor($e['description']), 'target_url' => $e['target_url'], 'error' => $e['error_message'],
            'outdated' => $e['status'] === 'published' && !napInFlight($e) ? napOutdatedFields($e, $rows[$cid] ?? null) : [],
            'published_at' => $e['published_at'], 'sent_at' => $e['sent_at'], 'updated_by' => $e['updated_by']];
    }
    $sites = array_map(fn($s) => ['id' => (int)$s['id'], 'name' => $s['name'], 'domain' => $s['domain'], 'enabled' => (int)$s['enabled']], napSiteList());
    $list = [];
    foreach ($cards ?? [] as $cid => $bySite) foreach ($bySite as $sid => $url) $list[] = ['client_id' => $cid, 'site_id' => $sid, 'url' => $url];
    return ['clients' => array_values($clients), 'sites' => $sites, 'entries' => $entries, 'cards' => $list, 'cards_checked' => $cards !== null];
}

/** Eksport: jeden wiersz na parę klient i katalog. Puste filtry = wszystko. */
function napCoverageCsv(array $clientIds = [], array $siteIds = [], ?array $cards = null): string {
    $d = napCoverage($cards);
    $card = [];
    foreach ($d['cards'] as $c) $card[$c['client_id']][$c['site_id']] = $c['url'];
    $map = [];
    foreach ($d['entries'] as $e) $map[$e['client_id']][$e['site_id']] = $e;
    $names = ['brak' => 'brak', 'szkic' => 'brak (szkic)', 'w_trakcie' => 'w trakcie', 'blad' => 'błąd', 'jest' => 'jest'];
    $h = fopen('php://temp', 'r+');
    fwrite($h, "\xEF\xBB\xBF");
    fputcsv($h, ['client_id', 'klient', 'domena_klienta', 'katalog', 'stan', 'link_w_katalogu', 'nieaktualne', 'adres_wpisu', 'url_docelowy', 'anchor_w_opisie', 'anchor_strona_internetowa', 'opublikowano', 'uwagi'], ';', '"', '');
    foreach ($d['clients'] as $c) {
        if ($clientIds && !in_array($c['id'], $clientIds, true)) continue;
        foreach ($d['sites'] as $s) {
            if ($siteIds && !in_array($s['id'], $siteIds, true)) continue;
            $e = $map[$c['id']][$s['id']] ?? null;
            $live = $e && $e['status'] === 'published';
            $bare = $card[$c['id']][$s['id']] ?? null;
            $note = $e['error'] ?? '';
            if ($note === '' && !$d['cards_checked'] && in_array($e['cell'] ?? 'brak', ['brak', 'szkic'], true)) $note = 'Nie sprawdzono, czy jest karta bez linku: baza katalogów niedostępna';
            $line = [$c['id'], $c['name'] . ($c['deleted'] ? ' (usunięty z panelu)' : ''), $c['domain'], $s['domain'], $bare !== null ? 'jest karta bez linku' : $names[$e['cell'] ?? 'brak'], $live ? 'tak' : 'nie', $e && $e['outdated'] ? 'tak' : '',
                $live ? $e['url'] : (string)$bare, $live ? $e['target_url'] : '', $live ? $e['link_anchor'] : '', $live ? $e['anchor'] : '', $live ? $e['published_at'] : '', $note];
            fputcsv($h, array_map(fn($v) => napCsvCell((string)$v), $line), ';', '"', '');
        }
    }
    rewind($h);
    return stream_get_contents($h);
}
