<?php
/**
 * NAP: odczyt bazy katalogów firm (MariaDB, repo katalogi-firm) i lista katalogów w panelu (nap_sites).
 *
 * Panel tylko czyta tabelę sites. Dane dostępowe bierze z pliku .env generatora na serwerze, nie z repo ani z ustawień.
 * Komunikaty błędów są pisane tutaj, bo treść PDOException zawiera nazwę użytkownika i hosta bazy.
 */
require_once __DIR__ . '/nap.php';

/** Baza katalogów niedostępna. Komunikat jest bezpieczny do pokazania użytkownikowi. */
class NapCatalogDbException extends RuntimeException {}

function napSetting(string $key): string {
    $stmt = getDb()->prepare('SELECT value FROM settings WHERE key = :k');
    $stmt->bindValue(':k', $key, SQLITE3_TEXT);
    $row = $stmt->execute()->fetchArray(SQLITE3_ASSOC);
    return $row ? trim((string)$row['value']) : '';
}

/** ~/katalogi/.env. PHP w Apache często nie zna HOME, więc katalog domowy bierzemy też ze ścieżki panelu (~/domains/...). */
function napDefaultEnvPath(): string {
    $dir = str_replace('\\', '/', __DIR__);
    $pos = strpos($dir, '/domains/');
    $home = $pos !== false ? substr($dir, 0, $pos) : rtrim(str_replace('\\', '/', (string)(getenv('HOME') ?: '')), '/');
    return $home . '/katalogi/.env';
}

function napEnvPath(): string {
    return napSetting('nap_env_path') ?: napDefaultEnvPath();
}

function napReadEnv(string $path): array {
    if (!@is_file($path)) throw new NapCatalogDbException("Nie znaleziono pliku z dostępem do bazy katalogów: $path");
    $lines = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) throw new NapCatalogDbException("Brak uprawnień do odczytu pliku $path");
    $vars = [];
    foreach ($lines as $line) {
        if ($line[0] === '#' || !str_contains($line, '=')) continue;
        [$k, $v] = explode('=', $line, 2);
        $vars[trim($k)] = trim($v, " \t\"'");
    }
    if (($vars['DB_DSN'] ?? '') === '') throw new NapCatalogDbException("Plik $path nie zawiera DB_DSN.");
    return $vars;
}

function napCatalogDb(): PDO {
    $env = napReadEnv(napEnvPath());
    try {
        return new PDO($env['DB_DSN'], $env['DB_USER'] ?? null, $env['DB_PASS'] ?? null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT => 4,
        ]);
    } catch (Throwable $e) {
        error_log('NAP: baza katalogów niedostępna, kod ' . $e->getCode());
        throw new NapCatalogDbException('Nie udało się połączyć z bazą katalogów. Spróbuj ponownie za chwilę.');
    }
}

/**
 * Serwisy z bazy katalogów. SELECT *, bo liczba firm (companies_count) doszła dopiero z migracją 004 silnika.
 * @return array [domena => ['domain', 'name', 'status', 'company_count' => ?int]]
 */
function napRemoteSites(): array {
    $pdo = napCatalogDb();
    try {
        $rows = $pdo->query('SELECT * FROM sites ORDER BY domain')->fetchAll();
    } catch (Throwable $e) {
        error_log('NAP: odczyt tabeli sites nieudany, kod ' . $e->getCode());
        throw new NapCatalogDbException('Połączono z bazą katalogów, ale nie udało się odczytać listy serwisów.');
    }
    $out = [];
    foreach ($rows as $r) {
        $domain = strtolower(trim((string)($r['domain'] ?? '')));
        if (!preg_match('/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/', $domain)) continue;
        $out[$domain] = [
            'domain'        => $domain,
            'name'          => trim((string)($r['name'] ?? '')) ?: $domain,
            'status'        => (string)($r['status'] ?? ''),
            'company_count' => isset($r['companies_count']) ? (int)$r['companies_count'] : null,
        ];
    }
    return $out;
}

/**
 * Karty klientów, które są w katalogach bez linku, zwykle z importu KRS. Dopasowanie jak client_find_company() w silniku:
 * po NIP, a gdy żadna firma nie ma tego NIP, po KRS firmy zapisanej bez NIP. Kilka zapytań na wszystkich klientów naraz.
 * SELECT *, bo client_ref i path doszły dopiero z migracją 004 silnika.
 * @param array $rows wiersze z client_id, nip, krs
 * @return array [client_id => [id katalogu w panelu => adres karty albo '']]
 */
function napCardsWithoutLink(array $rows, ?PDO $pdo = null): array {
    $pdo ??= napCatalogDb();
    $in = function (string $sql, array $vals) use ($pdo): array {
        $out = [];
        foreach (array_chunk(array_values(array_unique($vals)), 300) as $part) {
            $q = $pdo->prepare($sql . ' (' . implode(',', array_fill(0, count($part), '?')) . ')');
            $q->execute($part);
            array_push($out, ...$q->fetchAll(PDO::FETCH_ASSOC));
        }
        return $out;
    };
    $local = [];
    foreach (napSiteList() as $s) $local[$s['domain']] = (int)$s['id'];
    try {
        $byNip = array_column($in('SELECT * FROM companies WHERE nip IN', array_filter(array_column($rows, 'nip'))), null, 'nip');
        $byKrs = array_column($in('SELECT * FROM companies WHERE nip IS NULL AND krs IN', array_filter(array_column($rows, 'krs'))), null, 'krs');
        $clients = [];   // id firmy => klienci
        $companies = [];
        foreach ($rows as $r) {
            $co = $byNip[$r['nip'] ?? ''] ?? $byKrs[$r['krs'] ?? ''] ?? null;
            if (!$co || (($co['client_ref'] ?? null) !== null && (string)$co['client_ref'] !== (string)$r['client_id'])) continue;   // firma innego klienta
            $clients[(int)$co['id']][] = (int)$r['client_id'];
            $companies[(int)$co['id']] = $co;
        }
        if (!$clients) return [];
        $cards = $in("SELECT * FROM placements WHERE status = 'published' AND company_id IN", array_keys($clients));
        if (!$cards) return [];
        $linked = array_flip(array_column($in('SELECT placement_id FROM client_links WHERE placement_id IN', array_column($cards, 'id')), 'placement_id'));
        $domains = $pdo->query('SELECT id, domain FROM sites')->fetchAll(PDO::FETCH_KEY_PAIR);
        // Karta z importu nie ma zapisanego adresu. Podaje go lista zbudowanych stron, o ile pasuje dokładnie jedna
        $find = $pdo->prepare('SELECT path FROM page_state WHERE site_id = ? AND (path LIKE ? OR path LIKE ?) LIMIT 2');
        $out = [];
        foreach ($cards as $c) {
            $domain = strtolower((string)($domains[$c['site_id']] ?? ''));
            if (isset($linked[$c['id']]) || !isset($local[$domain])) continue;
            $path = (string)($c['path'] ?? '');
            if ($path === '' && preg_match('/^[a-z0-9-]+$/', (string)$c['slug'])) {
                $find->execute([$c['site_id'], '%/' . $c['slug'] . '/', '%/' . $c['slug'] . '-' . ($companies[(int)$c['company_id']]['nip'] ?? 'x') . '/']);
                $found = $find->fetchAll(PDO::FETCH_COLUMN);
                if (count($found) === 1) $path = $found[0];
            }
            foreach ($clients[(int)$c['company_id']] as $cid) $out[$cid][$local[$domain]] = str_starts_with($path, '/') ? "https://$domain$path" : '';
        }
        return $out;
    } catch (PDOException $e) {
        error_log('NAP: odczyt kart firm, kod ' . $e->getCode());
        throw new NapCatalogDbException('Nie udało się odczytać kart firm z bazy katalogów. Spróbuj ponownie za chwilę.');
    }
}

/** Katalogi panelu z liczbą opublikowanych linków klientów. */
function napSiteList(): array {
    $res = getDb()->query("SELECT s.*, COUNT(e.id) AS link_count, GROUP_CONCAT(e.client_id) AS linked_client_ids
        FROM nap_sites s LEFT JOIN nap_entries e ON e.nap_site_id = s.id AND e.status = 'published'
        GROUP BY s.id ORDER BY s.name COLLATE NOCASE");
    $out = [];
    while ($r = $res->fetchArray(SQLITE3_ASSOC)) $out[] = $r;
    return $out;
}

/**
 * Uzgadnia listę panelu z bazą katalogów: zapisuje liczby firm, zwraca serwisy do dodania i nieobecne w bazie.
 */
function napSyncSites(): array {
    $remote = napRemoteSites();
    $known = [];
    $missing = [];
    $stmt = getDb()->prepare('UPDATE nap_sites SET company_count = :c WHERE id = :id');
    foreach (napSiteList() as $s) {
        $known[$s['domain']] = true;
        $r = $remote[$s['domain']] ?? null;
        if (!$r) { $missing[] = $s['domain']; continue; }
        if ($r['company_count'] === null) continue;
        $stmt->bindValue(':c', $r['company_count'], SQLITE3_INTEGER);
        $stmt->bindValue(':id', $s['id'], SQLITE3_INTEGER);
        $stmt->execute();
        $stmt->reset();
    }
    return ['available' => array_values(array_diff_key($remote, $known)), 'missing' => $missing];
}

function napStyleClean($style): string {
    $style = trim(str_replace("\r\n", "\n", is_string($style) ? $style : ''));
    if (mb_strlen($style) < 20) throw new NapException('Opisz styl opisów dla tego katalogu (co najmniej 20 znaków).');
    if (mb_strlen($style) > 2000) throw new NapException('Profil stylu: maksymalnie 2000 znaków.');
    return $style;
}

/** Dodaje katalog, który istnieje w bazie katalogów. Nazwa i liczba firm pochodzą stamtąd, nie z przeglądarki. */
function napAddSite(string $domain, $style): int {
    $style = napStyleClean($style);
    $r = napRemoteSites()[strtolower(trim($domain))] ?? null;
    if (!$r) throw new NapException('Tego serwisu nie ma w bazie katalogów.');
    $db = getDb();
    $stmt = $db->prepare('INSERT OR IGNORE INTO nap_sites (domain, name, style_profile, company_count) VALUES (:d, :n, :s, :c)');
    $stmt->bindValue(':d', $r['domain'], SQLITE3_TEXT);
    $stmt->bindValue(':n', $r['name'], SQLITE3_TEXT);
    $stmt->bindValue(':s', $style, SQLITE3_TEXT);
    $stmt->bindValue(':c', $r['company_count'], $r['company_count'] === null ? SQLITE3_NULL : SQLITE3_INTEGER);
    $stmt->execute();
    if ($db->changes() !== 1) throw new NapException('Ten katalog jest już na liście.', 409);
    return $db->lastInsertRowID();
}

function napDeleteSite(int $id): void {
    $db = getDb();
    $stmt = $db->prepare('SELECT COUNT(*) AS n FROM nap_entries WHERE nap_site_id = :id');
    $stmt->bindValue(':id', $id, SQLITE3_INTEGER);
    if ($stmt->execute()->fetchArray(SQLITE3_ASSOC)['n'] > 0) throw new NapException('Katalog ma wpisy klientów. Zamiast usuwać, wyłącz go w edycji.', 409);
    $stmt = $db->prepare('DELETE FROM nap_sites WHERE id = :id');
    $stmt->bindValue(':id', $id, SQLITE3_INTEGER);
    $stmt->execute();
}
