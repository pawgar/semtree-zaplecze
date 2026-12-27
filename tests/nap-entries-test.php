<?php
/**
 * Testy wpisów NAP: php tests/nap-entries-test.php
 * Własna baza SQLite panelu, druga SQLite w pamięci udaje bazę katalogów. Bez sieci i bez klucza API.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
error_reporting(E_ALL & ~E_DEPRECATED);

$tmp = sys_get_temp_dir() . '/nap-entries-test-' . getmypid();
mkdir($tmp);
define('DB_PATH', "$tmp/test.sqlite");
register_shutdown_function(function () use ($tmp) {
    getDb()->close();
    array_map('unlink', array_filter(glob("$tmp/{,.}*", GLOB_BRACE) ?: [], 'is_file'));
    @rmdir($tmp);
});

require_once __DIR__ . '/../includes/nap_entries.php';

$passed = $failed = 0;
function ok($cond, string $label): void {
    global $passed, $failed;
    if ($cond) { $passed++; return; }
    $failed++;
    echo "BŁĄD: $label\n";
}
function same($exp, $act, string $label): void { ok($exp === $act, "$label\n  oczekiwano: " . json_encode($exp, JSON_UNESCAPED_UNICODE) . "\n  otrzymano:  " . json_encode($act, JSON_UNESCAPED_UNICODE)); }
function fails(string $class, callable $fn, string $label): ?Throwable {
    try { $fn(); } catch (Throwable $e) { ok($e instanceof $class, "$label (wyjątek " . get_class($e) . ': ' . $e->getMessage() . ')'); return $e; }
    ok(false, "$label (brak wyjątku)");
    return null;
}
function section(string $name): void { echo "- $name\n"; }

$db = getDb();
$db->enableExceptions(true);
$user = ['id' => 1, 'name' => 'admin'];
// Na serwerze domyślna ścieżka (~/katalogi/.env) prowadzi do produkcyjnej bazy: test wysłałby tam prawdziwe zlecenie
$db->exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('nap_env_path', '" . SQLite3::escapeString("$tmp/brak/.env") . "')");
$nips = ['5213003700', '7740001454', '5260250274'];
$facts = 'Zakład działa w Krakowie od 1998 roku. Wykonuje dachy skośne i płaskie, obróbki blacharskie oraz montaż rynien. Montuje okna dachowe marki Velux. Prowadzi też naprawy po wichurach. '
    . 'Pracuje dla właścicieli domów, wspólnot mieszkaniowych i firm. Zespół liczy 12 osób. Na wykonane dachy udziela 10 lat gwarancji. Dojeżdża do Skawiny, Wieliczki i Niepołomic. Pomiar i wycena odbywają się na miejscu. '
    . 'Materiały kupuje w hurtowni w Wieliczce. Biuro jest czynne od poniedziałku do piątku od 8:00 do 16:00. Stare pokrycia odbiera i przekazuje do utylizacji.';
$addClient = function (string $domain, string $name, string $nip, bool $approve = true) use ($db, $user, $facts): int {
    $db->exec("INSERT INTO clients (name, domain) VALUES ('$domain', '$domain')");
    $id = $db->lastInsertRowID();
    napSave($id, ['name' => $name, 'nip' => $nip, 'street' => 'Leśna 5', 'postal_code' => '30-001', 'city' => 'Kraków', 'voivodeship' => 'małopolskie', 'phone' => '+48 600 100 200',
        'target_url' => "https://$domain/", 'category' => 'budownictwo', 'facts' => $facts], 0, $user, $approve);
    return $id;
};
// Formularz wysyła zawsze komplet pól
$edit = fn(int $id, array $new, bool $approve = true) => napSave($id, $new + array_intersect_key(napRow($id), NAP_FIELDS), (int)napRow($id)['version'], $user, $approve);
$A = $addClient('dachy-krakow.pl', 'Dachy Leśniak sp. z o.o.', $nips[0]);
$B = $addClient('blacha.pl', 'Blacharstwo Nowicki', $nips[1]);
$C = $addClient('robocza.pl', 'Robocza Firma', $nips[2], false);
$row = napRow($A);

$t1 = 'Dachy skośne i płaskie, obróbki blacharskie oraz rynny to główne prace, które wykonuje ten zakład. Działa w Krakowie od 1998 roku. Zespół liczy 12 osób i montuje także okna dachowe marki Velux. Zlecenia pochodzą od właścicieli domów, wspólnot mieszkaniowych i firm. '
    . 'Opis realizowanych prac zawiera strona [[link]]Dachy Leśniak[[/link]]. Ekipa dojeżdża do Skawiny, Wieliczki i Niepołomic. Przed rozpoczęciem robót ktoś z zespołu przyjeżdża na pomiar i przygotowuje wycenę. Po wichurach zakład przyjmuje naprawy. Stare pokrycia odbiera i przekazuje do utylizacji. Na wykonany dach daje 10 lat gwarancji. Biuro przyjmuje klientów od poniedziałku do piątku.';
$t2 = 'Gdy wiatr zerwie pokrycie albo rynna zaczyna przeciekać, można zadzwonić do ekipy z Krakowa. Naprawia ona uszkodzenia po wichurach i kładzie nowe poszycia, zarówno na budynkach jednorodzinnych, jak i na blokach czy halach. Najpierw robi pomiar u klienta, potem podaje cenę. '
    . 'Gwarancja obejmuje 10 lat. Usunięte materiały trafiają do utylizacji, więc gruz nie zostaje na posesji. Firma powstała w 1998 roku, a dziś pracuje w niej 12 osób. Można tu zamówić też okno dachowe Velux z montażem. Szczegóły są pod adresem [[link]]dachy-krakow.pl[[/link]]. Dojazd obejmuje Wieliczkę, Skawinę oraz Niepołomice, a telefon w biurze jest odbierany od 8:00 do 16:00 w dni robocze.';
$anchor = 'dachy-krakow.pl';
$errors = fn(string $t, string $a = 'dachy-krakow.pl', array $o = [], ?array $r = null) => implode(' ', napCheckDescription($t, $a, $r ?? $row, $o)['errors']);

section('migracja');
$cols = function () use ($db) { $r = $db->query('PRAGMA table_info(nap_entries)'); $o = []; while ($c = $r->fetchArray(SQLITE3_ASSOC)) $o[] = $c['name']; return $o; };
$new = ['job_state', 'job_action', 'request_id', 'sent', 'live_hash', 'sent_at', 'updated_by', 'adopted'];
same([], array_diff($new, $cols()), 'świeża baza ma kolumny etapu 3');
$db->exec('DROP TABLE nap_entries');
$db->exec('CREATE TABLE nap_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER NOT NULL, nap_site_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT "draft", description TEXT NOT NULL DEFAULT "", anchor TEXT NOT NULL DEFAULT "",
    target_url TEXT NOT NULL DEFAULT "", nap_snapshot TEXT DEFAULT NULL, job_id INTEGER DEFAULT NULL, entry_url TEXT DEFAULT NULL, error_message TEXT DEFAULT NULL, check_result TEXT DEFAULT NULL, checked_at DATETIME DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP, published_at DATETIME DEFAULT NULL, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(client_id, nap_site_id))');
$db->exec("INSERT INTO nap_entries (client_id, nap_site_id, description) VALUES (77, 1, 'stary')");
migrateSchema($db);
migrateSchema($db);
same([], array_diff($new, $cols()), 'baza z etapu 2 dostaje brakujące kolumny, ponowna migracja nie szkodzi');
same('stary', $db->querySingle('SELECT description FROM nap_entries WHERE client_id = 77'), 'istniejący wpis zostaje');
$db->exec('DELETE FROM nap_entries');

section('poprawki walidacji');
foreach (['https://atlasbiznesowy.pl/', 'https://www.przekrojfirm.pl/firma/x/'] as $u) ok(napNormalizeField('target_url', $u)[1] !== null, "adres docelowy w katalogu odrzucony: $u");
same(null, napNormalizeField('target_url', 'https://dachy-krakow.pl/')[1], 'zwykły adres docelowy przechodzi');
foreach (['name' => 'Firma [NOWA NAZWA]', 'street' => '[ULICA] 5', 'city' => '[MIASTO]'] as $f => $v) ok(napNormalizeField($f, $v)[1] !== null, "znacznik do uzupełnienia w polu $f odrzucony");
same('+48 533 516 128', napNormalizeField('phone', '(+48) 533 516 128')[0], 'telefon z prefiksem w nawiasie');

section('kontrola opisu');
same('', $errors($t1), 'poprawny opis 1');
same('', $errors($t2), 'poprawny opis 2');
$cases = [
    'za krótki' => ['za krótki', 'Zakład kładzie dachy. [[link]]a[[/link]]'],
    'za długi' => ['za długi', $t1 . ' ' . str_repeat('Wykonuje obróbki blacharskie. ', 12)],
    'brak linku' => ['dokładnie jeden link', str_replace(['[[link]]', '[[/link]]'], '', $t1)],
    'dwa linki' => ['dokładnie jeden link', str_replace('Zespół', '[[link]]Zespół[[/link]]', $t1)],
    'odwrócone znaczniki' => ['dokładnie jeden link', strtr($t1, ['[[link]]' => '[[/link]]', '[[/link]]' => '[[link]]'])],
    'pusty link' => ['nie ma tekstu', str_replace(']]Dachy Leśniak[[', ']] [[', $t1)],
    'HTML' => ['znaczniki HTML', str_replace('Zespół', '<b>Zespół</b>', $t1)],
    'nawias kwadratowy' => ['nawiasy kwadratowe', str_replace('Zespół', '[MIASTO] Zespół', $t1)],
    'adres poza linkiem' => ['poza linkiem', str_replace('Zespół', 'https://dachy-krakow.pl/ Zespół', $t1)],
    'długi myślnik' => ['myślniki', str_replace('. Zespół', ' — Zespół', $t1)],
    'zwrot reklamowy' => ['reklamowy', str_replace('ten zakład', 'ten profesjonalny zakład', $t1)],
    'odmieniony zwrot reklamowy' => ['reklamowy', str_replace('ten zakład', 'ten lider rynku', $t1)],
    'zmyślona liczba' => ['liczby', str_replace('12 osób', '15 osób', $t1)],
    'zmyślona liczba słownie' => ['liczby', str_replace('12 osób', 'dwadzieścia osób', $t1)],
    'zmyślone miasto' => ['nazw', str_replace('Skawiny', 'Radomia', $t1)],
    'zmyślona marka' => ['nazw', str_replace('Velux', 'Fakro', $t1)],
    'obca domena' => ['nazw', str_replace('Zespół', 'Oferta jest na obca-domena.pl. Zespół', $t1)],
];
foreach ($cases as $label => [$part, $text]) ok(str_contains($errors($text), $part), "wykrywa: $label (" . $errors($text) . ')');
ok(str_contains($errors($t1, ''), 'Strona internetowa'), 'pusty anchor pola');
ok(str_contains($errors($t1, 'inna-domena.pl'), 'prowadzi do'), 'anchor z innym adresem niż cel linku');
same('', $errors(str_replace('Krakowie', 'mieście Kraków', $t1)), 'odmiana nazw własnych nie jest błędem');
same('', $errors(str_replace('12 osób', 'dwanaście osób', $t1)), 'liczba z faktów zapisana słownie');
$short = ['facts' => 'Zakład kładzie dachy i montuje rynny w Krakowie. Działa od 1998 roku. Naprawia pokrycia po wichurach.'] + $row;
$r = napCheckDescription('Zakład z Krakowa kładzie dachy i montuje rynny. Działa od 1998 roku. Przyjmuje też naprawy pokryć uszkodzonych przez wichury. Informacje o pracach i kontakt z ekipą są na stronie [[link]]dachy-krakow.pl[[/link]]. Można tam sprawdzić, jakie roboty wykonuje zespół i jak się umówić.', $anchor, $short);
ok(!$r['errors'] && $r['warnings'], 'przy małej liczbie faktów krótszy opis przechodzi z uwagą');

section('podobieństwo');
$id = napIdentityWords($row);
same(1.0, napSimilarity($t1, $t1, $id), 'ten sam tekst');
ok(napSimilarity($t1, $t2, $id) < 0.15, 'dwa niezależne opisy tej samej firmy: ' . napSimilarity($t1, $t2, $id));
ok(napSimilarity($t1, implode(' ', array_reverse(preg_split('/(?<=\.) /', $t1))), $id) > 0.8, 'przestawione zdania dalej są kopią');
ok(napSimilarity($t1, mb_substr($t1, 0, 300), $id) > 0.9, 'fragment jest kopią');
ok(napSimilarity($t1, str_replace(['Działa', 'Zespół', 'wykonuje'], ['Pracuje', 'Ekipa', 'robi'], $t1), $id) > NAP_SIMILARITY_MAX, 'podmiana kilku słów nie wystarcza');
same(0.0, napSimilarity('', $t1, $id), 'pusty tekst');
ok(str_contains($errors($t1, $anchor, [['label' => 'inny wpis', 'text' => $t1]]), 'zbyt podobny'), 'kontrola blokuje kopię');

section('anchory');
$used = [];
for ($i = 0; $i < 6; $i++) { [$x, $y] = napDefaultAnchors($row, $i); $used[] = $x; ok($x !== $y, "link w opisie i w polu mają różne teksty ($i)"); }
same(['Dachy Leśniak', 'dachy-krakow.pl', 'Dachy Leśniak sp. z o.o.'], array_slice($used, 0, 3), 'rotacja: nazwa, adres, pełna nazwa');
ok(napRotation($A, 2) !== napRotation($B, 2), 'ten sam katalog zaczyna u klientów od innego anchora');

section('generator');
$calls = [];
$ask = function (array $replies) use (&$calls) { $calls = []; return function (array $o) use (&$replies, &$calls) { $calls[] = $o; return ['text' => json_encode(array_shift($replies), JSON_UNESCAPED_UNICODE)]; }; };
$reply = fn(string $d, bool $enough = true, string $note = '') => ['enough_facts' => $enough, 'description' => $d, 'note' => $note];
$g = napGenerateEntry($A, 1, $user, $ask([$reply($t1)]));
ok($g['description'] === $t1 && $g['attempts'] === 1 && count($calls) === 1, 'dobry opis za pierwszym razem');
same('draft', napEntry($A, 1)['status'], 'opis zapisany jako szkic');
$g = napGenerateEntry($A, 1, $user, $ask([$reply(str_replace('12 osób', '40 osób', $t1)), $reply($t1)]));
ok($g['attempts'] === 2 && !$g['check']['errors'] && str_contains(end($calls[1]['messages'])['content'], '40'), 'błąd wraca do modelu z powodem i jest poprawiany');
$g = napGenerateEntry($A, 1, $user, $ask([$reply(str_replace('12 osób', '40 osób', $t1)), $reply('Krótko. 41 osób.')]));
ok(str_contains($g['description'], '40 osób') && $g['check']['errors'], 'po dwóch próbach zostaje lepsza wersja z listą błędów');
$g = napGenerateEntry($A, 2, $user, $ask([$reply($t2)]));
ok(str_contains($calls[0]['messages'][0]['content'], '<poprzednie_opisy>') && str_contains($calls[0]['messages'][0]['content'], '40 osób'), 'model widzi opisy z innych katalogów');
ok(str_contains(fails('NapException', fn() => napGenerateEntry($A, 3, $user, $ask([$reply('', false, 'Brakuje zakresu usług.')])), 'za mało faktów')->getMessage(), 'Brakuje zakresu usług'), 'powód od modelu trafia do komunikatu');
fails('NapException', fn() => napGenerateEntry($C, 1, $user, $ask([$reply($t1)])), 'generator nie działa dla niezatwierdzonego klienta');
same(0, count($calls), 'i nie pyta wtedy modelu');
fails('NapException', fn() => napGenerateDescription(['facts' => 'Sklep.'] + $row, napSite(1), 'x', 'y', [], [], $ask([])), 'bez faktów model nie jest pytany');
$db->exec('DELETE FROM nap_entries');

// Baza katalogów na niby. Id serwisów inne niż w panelu, tak jak na produkcji
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$pdo->exec("CREATE TABLE sites (id INTEGER PRIMARY KEY, domain TEXT); CREATE TABLE jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, site_id INT, type TEXT, payload TEXT, status TEXT DEFAULT 'pending', result TEXT, error TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
foreach (napSiteList() as $s) $pdo->exec("INSERT INTO sites VALUES (" . ($s['id'] + 40) . ", '{$s['domain']}')");
$count = fn() => (int)$pdo->query('SELECT COUNT(*) FROM jobs')->fetchColumn();
$finish = function (int $job, string $state, array $extra = []) use ($pdo) {
    $res = $state === 'failed' ? ['state' => 'failed', 'errors' => $extra['errors'] ?? []] : ['state' => $state, 'url' => "https://katalog.pl/firma-$job/"] + $extra;
    $pdo->prepare('UPDATE jobs SET status = ?, result = ?, error = ? WHERE id = ?')->execute([$state === 'failed' ? 'failed' : 'done', json_encode($res), $extra['error'] ?? null, $job]);
};
$send = fn(int $c, int $s, ?string $t = null, string $action = 'upsert', bool $update = false, ?string $a = 'dachy-krakow.pl') => napSendMany($c, [['site_id' => $s] + ($t === null ? [] : ['text' => $t, 'anchor' => $a])], $action, $user, $update, $pdo)[0];
$cell = fn(int $c, int $s) => napCell(napEntry($c, $s))[0];

section('blokada publikacji');
$e = fails('NapException', fn() => $send($C, 1, $t1), 'klient niezatwierdzony');
same(409, $e->status, 'kod 409');
fails('NapException', fn() => $send($C, 1, $t1, 'upsert', true), 'aktualizacja klienta niezatwierdzonego');
fails('NapException', fn() => napSendEntry($pdo, napRemoteSiteIds($pdo), $C, 1, 'upsert', $user, ['text' => $t1, 'anchor' => 'x']), 'pojedyncza wysyłka też sprawdza zatwierdzenie');
fails('NapException', fn() => napUpdateOutdated($C, $user, $pdo), 'aktualizacja zbiorcza klienta niezatwierdzonego');
fails('NapException', fn() => $send(9999, 1, $t1), 'nieistniejący klient');
same('error', $send($A, 1, str_replace('12 osób', '40 osób', $t1))['result'], 'opis z błędem');
$db->exec('UPDATE nap_sites SET enabled = 0 WHERE id = 5');
same('error', $send($A, 5, $t1)['result'], 'wyłączony katalog');
$db->exec("UPDATE nap_sites SET enabled = 1 WHERE id = 5; UPDATE client_nap SET city = 'Skawina' WHERE client_id = $A");
fails('NapException', fn() => $send($A, 1, $t1), 'dane zmienione w bazie po zatwierdzeniu');
$db->exec("UPDATE client_nap SET city = 'Kraków' WHERE client_id = $A");
same(0, $count(), 'żadna z tych prób nie zapisała zadania');

section('wysyłka i stany');
$r = $send($A, 1, $t1);
same('queued', $r['result'], 'wysłane');
$job = $pdo->query('SELECT * FROM jobs')->fetch();
$p = json_decode($job['payload'], true);
same([41, 'client_upsert', 'pending'], [(int)$job['site_id'], $job['type'], $job['status']], 'zadanie ma id serwisu z bazy katalogów');
same([(string)$A, $t1, ['url' => 'https://dachy-krakow.pl/', 'anchor' => 'dachy-krakow.pl', 'rel' => 'dofollow']], [$p['client_ref'], $p['description'], $p['link']], 'payload zgodny z kontraktem');
ok($p['company']['nip'] === $nips[0] && !isset($p['company']['facts']) && !isset($p['company']['target_url']), 'fakty nie wychodzą poza panel');
same('w_trakcie', $cell($A, 1), 'w trakcie');
same('error', $send($A, 1, $t1)['result'], 'drugie kliknięcie odrzucone');
same('error', $send($A, 1, $t2, 'upsert', true)['result'], 'aktualizacja w trakcie odrzucona');
same('error', $send($A, 1, null, 'remove')['result'], 'usunięcie w trakcie odrzucone');
same(1, $count(), 'jedno zadanie');
ok(!napSaveDraft($A, 1, 'nowy', 'x', $user) && napEntry($A, 1)['description'] === $t1, 'szkic nie nadpisuje wysłanego opisu');
fails('NapException', fn() => napDeleteDraft($A, 1), 'wysyłanego wpisu nie da się skasować jako szkic');
same(0, napRefreshEntries($pdo), 'bez zmian w kolejce nic się nie zmienia');
$finish(1, 'saved');
napRefreshEntries($pdo);
same(['w_trakcie', 'saved'], [$cell($A, 1), napEntry($A, 1)['job_state']], 'zapisane, czeka na build');
$finish(1, 'build_failed', ['build_error' => 'brak miejsca']);
napRefreshEntries($pdo);
same(['blad', 'brak miejsca'], [$cell($A, 1), napEntry($A, 1)['error_message']], 'build_failed z powodem');
$finish(1, 'live');
napRefreshEntries($pdo);
$e = napEntry($A, 1);
same(['jest', 'published', null, 'https://katalog.pl/firma-1/'], [$cell($A, 1), $e['status'], $e['error_message'], $e['entry_url']], 'następny build publikuje bez ponawiania');
same('Kraków', napDecode($e['nap_snapshot'])['city'], 'kopia danych firmy');
same('unchanged', $send($A, 1, $t1, 'upsert', true)['result'], 'aktualizacja bez zmian niczego nie wysyła');
same('error', $send($A, 1, $t2)['result'], 'dodanie istniejącego wpisu wymaga aktualizacji');
same(1, $count(), 'nadal jedno zadanie');

section('nieudana aktualizacja i usuwanie');
$r = $send($A, 1, $t2, 'upsert', true);
$finish($r['job_id'], 'failed', ['error' => 'NIP ma już wpis innego klienta', 'errors' => [['field' => 'company.nip', 'message' => 'x']]]);
napRefreshEntries($pdo);
$e = napEntry($A, 1);
same(['blad', 'published', 'NIP ma już wpis innego klienta'], [$cell($A, 1), $e['status'], $e['error_message']], 'odrzucona aktualizacja nie kasuje informacji o wpisie');
$r = $send($A, 1, null, 'upsert', true);
same('queued', $r['result'], 'ponowienie po błędzie');
$finish($r['job_id'], 'live');
napRefreshEntries($pdo);
$r = $send($A, 1, null, 'remove');
same(['client_ref' => (string)$A], array_diff_key(json_decode($pdo->query("SELECT payload FROM jobs WHERE id = {$r['job_id']}")->fetchColumn(), true), ['request_id' => 1]), 'payload usunięcia');
$finish($r['job_id'], 'live');
napRefreshEntries($pdo);
same(['brak', 'removed'], [$cell($A, 1), napEntry($A, 1)['status']], 'usunięty');
same('error', $send($A, 1, null, 'remove')['result'], 'drugi raz nie ma czego usuwać');
$r = $send($A, 1, $t1);
$finish($r['job_id'], 'superseded');
napRefreshEntries($pdo);
same(['superseded', 'removed'], [napEntry($A, 1)['job_state'], napEntry($A, 1)['status']], 'superseded przy dodaniu: wpisu nie ma');
$r = $send($A, 1, $t1);
$finish($r['job_id'], 'live');
napRefreshEntries($pdo);
$r = $send($A, 1, null, 'remove');
$finish($r['job_id'], 'failed', ['error' => 'brak wpisu', 'errors' => [['field' => 'client_ref', 'message' => 'brak wpisu']]]);
napRefreshEntries($pdo);
same('removed', napEntry($A, 1)['status'], 'usuwanie wpisu, którego katalog nie zna, kończy się usunięciem');
$n = $count();
$db->exec("UPDATE client_nap SET approved_at = NULL, approved_hash = NULL WHERE client_id = $B");
$db->exec("INSERT INTO nap_entries (client_id, nap_site_id, status, job_state, job_action, description, anchor) VALUES ($B, 4, 'published', 'live', 'upsert', 'x', 'y')");
same('queued', $send($B, 4, null, 'remove')['result'], 'usunąć można także wpis klienta z niezatwierdzonymi danymi');
$db->exec("DELETE FROM nap_entries WHERE client_id = $B");
$edit($B, [], true);

section('przerwany zapis dwóch baz');
$dead = new class('sqlite::memory:') extends PDO {
    public function prepare($q, $o = []): PDOStatement|false { throw new PDOException('zerwane połączenie'); }
};
$ids = napRemoteSiteIds($pdo);
fails('NapCatalogDbException', fn() => napSendEntry($dead, $ids, $A, 2, 'upsert', $user, ['text' => $t2, 'anchor' => $anchor]), 'zerwane połączenie przy zapisie');
$e = napEntry($A, 2);
same(['sending', null], [$e['job_state'], $e['job_id']], 'zostaje stan „wysyłanie”');
same('error', $send($A, 2, $t2)['result'], 'do czasu rozstrzygnięcia nie da się wysłać drugi raz');
napRefreshEntries($pdo);
same('sending', napEntry($A, 2)['job_state'], 'świeże zlecenie czeka');
$pdo->prepare("INSERT INTO jobs (site_id, type, payload) VALUES (42, 'client_upsert', ?)")->execute([json_encode(['client_ref' => (string)$A, 'request_id' => $e['request_id']])]);
napRefreshEntries($pdo);
same(['queued', (int)$pdo->lastInsertId()], [napEntry($A, 2)['job_state'], napEntry($A, 2)['job_id']], 'zadanie, które jednak dotarło, jest rozpoznane po request_id');
$db->exec("UPDATE nap_entries SET job_state = 'sending', job_id = NULL, request_id = 'nieznane', sent_at = datetime('now', '-1 hour') WHERE id = {$e['id']}");
napRefreshEntries($pdo);
same('failed', napEntry($A, 2)['job_state'], 'zlecenie, które nie dotarło, po limicie czasu jest błędem do ponowienia');
$db->exec("UPDATE nap_entries SET job_state = 'queued', job_id = 9999 WHERE id = {$e['id']}");
napRefreshEntries($pdo);
same('failed', napEntry($A, 2)['job_state'], 'zadanie skasowane z kolejki');
ok(!napUpdateEntry((int)$e['id'], ['job_state' => 'live'], 'inne-zlecenie'), 'wynik starszego zlecenia nie nadpisuje nowszego');
$n = $count();
$before = $db->querySingle('SELECT group_concat(job_state || status || updated_at) FROM nap_entries');
fails('NapCatalogDbException', fn() => napSendMany($A, [['site_id' => 3, 'text' => $t1, 'anchor' => $anchor]], 'upsert', $user), 'brak bazy katalogów przerywa przed zapisem');
same($before, $db->querySingle('SELECT group_concat(job_state || status || updated_at) FROM nap_entries'), 'i nie zmienia stanu wpisów');
$old = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$old->exec('CREATE TABLE sites (id INTEGER, domain TEXT); CREATE TABLE jobs (id INTEGER)');
fails('NapCatalogDbException', fn() => napRemoteSiteIds($old), 'silnik bez obsługi klientów jest rozpoznany');

section('nieaktualne wpisy');
$db->exec('DELETE FROM nap_entries');
$pdo->exec('DELETE FROM jobs');
foreach ([[1, $t1], [2, $t2]] as [$s, $t]) { $r = $send($A, $s, $t); same('queued', $r['result'], "wysłany $s: " . ($r['error'] ?? '')); $finish($r['job_id'], 'live'); }
napRefreshEntries($pdo);
same([], napUpdateOutdated($A, $user, $pdo), 'nic do aktualizacji');
$edit($A, ['facts' => $facts . ' Ma własny podnośnik.'], true);
same([], napUpdateOutdated($A, $user, $pdo), 'zmiana samych faktów nie dotyczy katalogów');
$edit($A, ['phone' => '+48 601 222 333', 'target_url' => 'https://lesniak-dachy.pl/'], false);
$out = array_values(array_filter(napCoverage()['entries'], fn($e) => $e['outdated']));
same([2, ['Telefon', NAP_FIELDS['target_url']]], [count($out), $out[0]['outdated']], 'zmiana telefonu i adresu: oba wpisy nieaktualne');
fails('NapException', fn() => napUpdateOutdated($A, $user, $pdo), 'niezatwierdzona zmiana nie wychodzi');
$edit($A, [], true);
$n = $count();
$res = napUpdateOutdated($A, $user, $pdo);
same(['queued', 'queued'], array_column($res, 'result'), 'jedno wywołanie wysyła oba: ' . json_encode($res, JSON_UNESCAPED_UNICODE));
same(2, $count() - $n, 'dwa zadania');
$last = json_decode($pdo->query('SELECT payload FROM jobs ORDER BY id DESC LIMIT 1')->fetchColumn(), true);
same(['https://lesniak-dachy.pl/', 'lesniak-dachy.pl', '+48 601 222 333'], [$last['link']['url'], $last['link']['anchor'], $last['company']['phone']], 'nowe dane i anchor z nowym adresem');
ok(str_contains($last['description'], '[[link]]lesniak-dachy.pl[[/link]]'), 'stary adres w opisie zamieniony');
same([], napUpdateOutdated($A, $user, $pdo), 'drugie kliknięcie w trakcie niczego nie dubluje');
foreach ($pdo->query("SELECT id FROM jobs WHERE status = 'pending'")->fetchAll() as $j) $finish((int)$j['id'], 'live');
napRefreshEntries($pdo);
same([], array_filter(napCoverage()['entries'], fn($e) => $e['outdated']), 'po publikacji wszystko aktualne');

section('odtworzenie z historii');
$r = $send($A, 2, null, 'remove');
$finish($r['job_id'], 'live');
$pdo->exec("INSERT INTO jobs (site_id, type, payload, status) VALUES (41, 'client_upsert', '{\"client_ref\":\"T-spoza-panelu\"}', 'done'), (999, 'client_upsert', '{\"client_ref\":\"$A\"}', 'done')");
napRefreshEntries($pdo);
$dump = function () use ($db) { $o = []; $q = $db->query('SELECT client_id, nap_site_id, status, job_state, job_action, job_id, entry_url, description, anchor, target_url, nap_snapshot, live_hash FROM nap_entries ORDER BY 1, 2'); while ($x = $q->fetchArray(SQLITE3_ASSOC)) $o[] = $x; return $o; };
$was = $dump();
$db->exec('DELETE FROM nap_entries');
same(['added' => 2, 'fixed' => 0], napRebuildEntries($pdo), 'dwa wpisy, obce zadania pominięte');
same($was, $dump(), 'stan identyczny jak przed utratą');
same(['added' => 0, 'fixed' => 0], napRebuildEntries($pdo), 'powtórka nic nie zmienia');
$db->exec("UPDATE nap_entries SET job_id = 1, status = 'draft', job_state = NULL WHERE nap_site_id = 1");
same(['added' => 0, 'fixed' => 1], napRebuildEntries($pdo), 'wiersz ze starszej kopii bazy jest poprawiony');
same($was, $dump(), 'i zgodny z historią');

section('karty z KRS bez linku');
$pdo->exec("CREATE TABLE companies (id INTEGER PRIMARY KEY, source TEXT, client_ref TEXT, nip TEXT, krs TEXT); CREATE TABLE placements (id INTEGER PRIMARY KEY, company_id INT, site_id INT, slug TEXT, path TEXT, status TEXT);
    CREATE TABLE client_links (placement_id INT); CREATE TABLE page_state (site_id INT, path TEXT)");
$pdo->exec("INSERT INTO companies VALUES (1, 'krs', NULL, '{$nips[0]}', '0000000001'), (2, 'krs', NULL, NULL, '0000000002'), (3, 'krs', NULL, '1111111111', '0000000003')");
$pdo->exec("INSERT INTO placements VALUES (1, 1, 41, 'dachy', NULL, 'published'), (2, 2, 42, 'blacha', NULL, 'published'), (3, 1, 43, 'dachy', NULL, 'removed'), (4, 3, 41, 'obca', NULL, 'published'), (5, 1, 44, 'dachy', '/stala/dachy/', 'published')");
$pdo->exec("INSERT INTO page_state VALUES (41, '/krakow/dachy/'), (41, '/inne-dachy/'), (42, '/a/blacha/'), (42, '/b/blacha/')");
$cl = fn(int $id, string $nip, string $krs) => ['client_id' => $id, 'nip' => $nip, 'krs' => $krs];
$find = fn(array ...$rows) => napCardsWithoutLink($rows, $pdo);
$site = fn(int $remote) => napSite($remote - 40)['domain'];
same([$A => [1 => "https://{$site(41)}/krakow/dachy/", 4 => "https://{$site(44)}/stala/dachy/"]], $find($cl($A, $nips[0], '')), 'po NIP, z adresem; usunięta karta się nie liczy');
same([$B => [2 => '']], $find($cl($B, $nips[1], '0000000002')), 'po KRS, gdy firma nie ma NIP; niejednoznaczny adres nie jest podawany');
same([], $find($cl($C, $nips[2], '')), 'brak dopasowania');
same([], $find($cl($C, $nips[2], '0000000003')), 'KRS firmy z innym NIP nie jest dopasowaniem');
same([], $find($cl($C, '', '')), 'klient bez NIP i KRS');
same([$A, $B], array_keys($find($cl($A, $nips[0], ''), $cl($B, $nips[1], '0000000002'), $cl($C, $nips[2], ''))), 'wielu klientów naraz');
$pdo->exec('INSERT INTO client_links VALUES (5)');
same([1], array_keys($find($cl($A, $nips[0], ''))[$A]), 'karta z linkiem nie jest kartą bez linku');
$pdo->exec("UPDATE companies SET client_ref = '777' WHERE id = 1");
same([], $find($cl($A, $nips[0], '')), 'karta innego klienta nie jest do przejęcia');
$pdo->exec("UPDATE companies SET client_ref = '$A' WHERE id = 1");
same(1, count($find($cl($A, $nips[0], ''))), 'własna stara karta jest');
$bare = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
fails('NapCatalogDbException', fn() => napCardsWithoutLink([$cl($A, $nips[0], '')], $bare), 'błąd odczytu daje komunikat');

$db->exec('DELETE FROM nap_entries');
$pdo->exec('CREATE TABLE old AS SELECT * FROM jobs; DELETE FROM jobs');
$cards = [$A => [1 => 'https://k.pl/x/'], $B => [2 => '']];
$d = napCoverage($cards);
same([[$A, 1, 'https://k.pl/x/'], [$B, 2, '']], array_map('array_values', $d['cards']), 'karty w widoku');
$csv = napCoverageCsv([], [], $cards);
same(2, substr_count($csv, ';"jest karta bez linku";nie;'), 'CSV: osobny stan, nie liczy się jako link');
ok(str_contains($csv, 'https://k.pl/x/') && !str_contains($csv, 'Nie sprawdzono'), 'CSV: adres karty');
ok(!napCoverage()['cards_checked'] && str_contains(napCoverageCsv(), 'Nie sprawdzono'), 'bez bazy katalogów widok i CSV mówią, że kart nie sprawdzono');
fails('NapException', fn() => $send($C, 1, $t1), 'przejęcie karty też wymaga zatwierdzonych danych');
$tA = str_replace('dachy-krakow.pl', 'lesniak-dachy.pl', $t2);
$r = $send($A, 1, $tA, 'upsert', false, 'lesniak-dachy.pl');
same('queued', $r['result'], 'przejęcie to zwykłe dodanie wpisu: ' . ($r['error'] ?? ''));
same([$B], array_column(napCoverage($cards)['cards'], 'client_id'), 'w trakcie przejmowania karta nie jest już oznaczona jako wolna');
$finish($r['job_id'], 'saved', ['created' => false, 'converted_from_krs' => true]);
napRefreshEntries($pdo);
$finish($r['job_id'], 'live', ['created' => false, 'converted_from_krs' => true]);
napRefreshEntries($pdo);
same(['published', 1], [napEntry($A, 1)['status'], napEntry($A, 1)['adopted']], 'przejęty wpis jest zapamiętany');
$r = $send($A, 2, $t1, 'upsert', false, 'lesniak-dachy.pl');
$finish($r['job_id'], 'build_failed', ['created' => true, 'converted_from_krs' => true]);
napRefreshEntries($pdo);
$r = $send($A, 2, null, 'upsert', true);
$finish($r['job_id'], 'live', ['created' => false]);
napRefreshEntries($pdo);
same(0, napEntry($A, 2)['adopted'], 'nowa karta firmy z KRS i ponowienie po błędzie to nie przejęcie');
$db->exec('DELETE FROM nap_entries');
napRebuildEntries($pdo);
same([1, 0], [napEntry($A, 1)['adopted'], napEntry($A, 2)['adopted']], 'odtworzenie z historii zachowuje oznaczenie');
$r = $send($A, 1, null, 'remove');
$finish($r['job_id'], 'live');
napRefreshEntries($pdo);
same(0, napEntry($A, 1)['adopted'], 'po usunięciu oznaczenie znika');
$db->exec('DELETE FROM nap_entries');
$pdo->exec('DELETE FROM jobs; INSERT INTO jobs SELECT * FROM old');
napRebuildEntries($pdo);

section('widok i eksport');
napSaveDraft($A, 3, 'szkic', 'x', $user);
$d = napCoverage();
same(['jest', 'brak', 'szkic'], array_column($d['entries'], 'cell'), 'stany komórek');
same([3, 5], [count($d['clients']), count($d['sites'])], 'wszyscy klienci i katalogi');
$lines = explode("\n", trim(napCoverageCsv()));
same(16, count($lines), 'CSV: nagłówek i 3 × 5 wierszy');
ok(str_starts_with($lines[0], "\xEF\xBB\xBFclient_id;klient;"), 'CSV z BOM i średnikiem');
$line = implode('', preg_grep('/;przekrojfirm\.pl;jest;tak;/', $lines));
ok(str_contains($line, 'https://lesniak-dachy.pl/'), 'CSV: opublikowany wpis z adresem docelowym');
same(3, count(explode("\n", trim(napCoverageCsv([$A], [1, 2])))), 'CSV z filtrami');
$db->exec("UPDATE clients SET name = '=HYPERLINK(1)' WHERE id = $B");
ok(!str_contains(napCoverageCsv([$B]), ';=HYPERLINK'), 'CSV: formuła w nazwie unieszkodliwiona');
$db->exec("DELETE FROM clients WHERE id = $A");
$c = array_values(array_filter(napCoverage()['clients'], fn($c) => $c['deleted']));
same([1, $A, 'Dachy Leśniak sp. z o.o.'], [count($c), $c[0]['id'] ?? 0, $c[0]['name'] ?? ''], 'klient usunięty z panelu zostaje na liście, dopóki ma wpis');
$r = fails('NapException', fn() => $send($A, 1, null, 'upsert', true), 'jego wpisu nie da się zaktualizować');
same('queued', $send($A, 1, null, 'remove')['result'], 'ale można go usunąć z katalogu');

echo "\nZaliczone: $passed, błędy: $failed\n";
exit($failed ? 1 : 0);
