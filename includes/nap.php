<?php
/**
 * NAP: dane firm klientów do wpisów w katalogach firm.
 *
 * Reguły walidacji odpowiadają kontraktowi zadania client_upsert w repo katalogi-firm
 * (engine/src/lib/clients.php). Dane uznane tu za "gotowe" silnik katalogów ma przyjąć.
 *
 * O tym, czy klienta wolno publikować, rozstrzyga wyłącznie napClientIsReady().
 */
require_once __DIR__ . '/../db.php';

const NAP_FIELDS = [
    'name'        => 'Nazwa firmy',
    'short_name'  => 'Nazwa skrócona',
    'legal_form'  => 'Forma prawna',
    'nip'         => 'NIP',
    'regon'       => 'REGON',
    'krs'         => 'KRS',
    'street'      => 'Ulica i numer',
    'postal_code' => 'Kod pocztowy',
    'city'        => 'Miejscowość',
    'voivodeship' => 'Województwo',
    'gmina'       => 'Gmina',
    'powiat'      => 'Powiat',
    'phone'       => 'Telefon',
    'email'       => 'E-mail',
    'pkd'         => 'PKD',
    'category'    => 'Branża',
    'target_url'  => 'URL docelowy',
    'facts'       => 'Fakty o firmie',
];

const NAP_REQUIRED = ['name', 'nip', 'street', 'postal_code', 'city', 'voivodeship', 'phone', 'target_url'];

const NAP_STATES = [
    'brak'             => 'Brak danych',
    'niepelne'         => 'Niepełne',
    'do_zatwierdzenia' => 'Do zatwierdzenia',
    'gotowe'           => 'Gotowe',
];

const NAP_VOIVODESHIPS = ['dolnośląskie', 'kujawsko-pomorskie', 'lubelskie', 'lubuskie', 'łódzkie', 'małopolskie', 'mazowieckie', 'opolskie',
    'podkarpackie', 'podlaskie', 'pomorskie', 'śląskie', 'świętokrzyskie', 'warmińsko-mazurskie', 'wielkopolskie', 'zachodniopomorskie'];

/** Branże katalogów: klucz => [nazwa, działy PKD]. Kopia taxonomy_definition() z silnika katalogów. */
function napCategories(): array {
    return [
        'handel'                => ['Handel', [46, 47]],
        'uslugi-dla-biznesu'    => ['Usługi dla biznesu', [70, 71, 72, 73, 74, 77, 78, 79, 80, 82]],
        'budownictwo'           => ['Budownictwo i remonty', [41, 42, 43]],
        'przemysl'              => ['Przemysł i produkcja', range(5, 33)],
        'nieruchomosci'         => ['Nieruchomości', [68]],
        'transport'             => ['Transport i logistyka', [49, 50, 51, 52, 53]],
        'prawo-i-finanse'       => ['Prawo i finanse', [64, 65, 66, 69]],
        'it'                    => ['IT i technologie', [61, 62, 63]],
        'energetyka-srodowisko' => ['Energetyka i środowisko', [35, 36, 37, 38, 39]],
        'gastronomia'           => ['Gastronomia', [55, 56]],
        'uslugi-dla-domu'       => ['Usługi dla domu', [81, 95, 96, 97]],
        'zdrowie-uroda'         => ['Zdrowie i uroda', [75, 86, 87, 88]],
        'edukacja'              => ['Edukacja i szkolenia', [85]],
        'media-reklama'         => ['Media i reklama', [58, 59, 60]],
        'kultura-sport'         => ['Kultura, sport i rekreacja', [90, 91, 92, 93]],
        'motoryzacja'           => ['Motoryzacja', [45]],
        'rolnictwo'             => ['Rolnictwo', [1, 2, 3]],
    ];
}

function napCategoryForPkd(string $pkd): ?string {
    if (!preg_match('/^(\d{2})/', $pkd, $m)) return null;
    foreach (napCategories() as $key => [, $divisions]) {
        if (in_array((int)$m[1], $divisions, true)) return $key;
    }
    return null;
}

// ── Walidacja ───────────────────────────────────────────────

function napNipValid(string $nip): bool {
    if (!preg_match('/^\d{10}$/', $nip) || $nip === '0000000000') return false;
    $sum = 0;
    foreach ([6, 5, 7, 2, 3, 4, 5, 6, 7] as $i => $w) $sum += $w * (int)$nip[$i];
    return $sum % 11 === (int)$nip[9];
}

function napRegonValid(string $regon): bool {
    $check = function (array $weights) use ($regon): bool {
        $sum = 0;
        foreach ($weights as $i => $w) $sum += $w * (int)$regon[$i];
        return $sum % 11 % 10 === (int)$regon[count($weights)];
    };
    if (!preg_match('/^(\d{9}|\d{14})$/', $regon) || !$check([8, 9, 2, 3, 4, 5, 6, 7])) return false;
    return strlen($regon) === 9 || $check([2, 4, 8, 5, 0, 9, 7, 3, 6, 1, 2, 4, 8]);
}

/** Numer telefonu do porównań: same cyfry z prefiksem kraju. Null = nieprawidłowy albo kilka numerów naraz. */
function napPhoneDigits(string $phone): ?string {
    if (!preg_match('/^[+(\d][\d\s\-.()\/]*$/', $phone)) return null;
    $d = preg_replace('/\D/', '', $phone);
    if (str_starts_with($d, '00')) $d = substr($d, 2);
    elseif ($phone[0] !== '+') {
        if (strlen($d) === 10 && $d[0] === '0') $d = substr($d, 1);
        if (strlen($d) === 9) $d = '48' . $d;
    }
    if (str_starts_with($d, '48')) return strlen($d) === 11 ? $d : null;
    return ($phone[0] === '+' || str_starts_with($phone, '00')) && strlen($d) >= 8 && strlen($d) <= 15 ? $d : null;
}

function napUrlValid(string $url): bool {
    if (strlen($url) > 400 || preg_match('/[\s<>"\'\\\\]/u', $url)) return false;
    $p = parse_url($url);
    if (!$p || !in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true) || isset($p['user'])) return false;
    return (bool)preg_match('/^([\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}][\p{L}\p{N}-]*[\p{L}\p{N}]$/u', $p['host'] ?? '');
}

/** Czy adres prowadzi do któregoś z katalogów z listy nap_sites. Silnik odrzuca taki link (client_validate). */
function napUrlIsCatalog(string $url): bool {
    $host = preg_replace('/^www\./', '', mb_strtolower((string)parse_url($url, PHP_URL_HOST)));
    $stmt = getDb()->prepare('SELECT 1 FROM nap_sites WHERE domain = :d');
    $stmt->bindValue(':d', $host, SQLITE3_TEXT);
    return (bool)$stmt->execute()->fetchArray();
}

/** Znacznik do uzupełnienia, np. [NOWA NAZWA]. Kopia client_has_placeholder() z silnika: taki tekst zatrzymałby build katalogu. */
function napHasPlaceholder(string $s): bool {
    return preg_match('/\[[A-ZĄĆĘŁŃÓŚŹŻ][A-ZĄĆĘŁŃÓŚŹŻ0-9 \-\/.:]{2,}\]/u', $s) === 1;
}

/** Formy prawne z rejestru i skróty, w których je zapisujemy. */
function napLegalForms(): array {
    return [
        'SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ SPÓŁKA KOMANDYTOWA' => 'sp. z o.o. sp.k.',
        'SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ' => 'sp. z o.o.',
        'SPÓŁKA KOMANDYTOWO-AKCYJNA' => 'S.K.A.',
        'PROSTA SPÓŁKA AKCYJNA' => 'P.S.A.',
        'SPÓŁKA AKCYJNA' => 'S.A.',
        'SPÓŁKA KOMANDYTOWA' => 'sp.k.',
        'SPÓŁKA JAWNA' => 'sp.j.',
        'SPÓŁKA PARTNERSKA' => 'sp.p.',
    ];
}

/** Wzorzec skrótu formy prawnej z dowolnymi kropkami i odstępami ("sp. z o.o.", "SP Z O. O."). */
function napLegalFormRegex(string $abbr): string {
    return '/(?<!\p{L})' . implode('[.\s]*', preg_split('//u', preg_replace('/[.\s]/u', '', $abbr), -1, PREG_SPLIT_NO_EMPTY)) . '(?![\p{L}\p{N}])/iu';
}

/** Pełna nazwa albo dowolny zapis skrótu => skrót z napLegalForms(); inne formy bez zmian. */
function napLegalForm(string $v): string {
    foreach (napLegalForms() as $long => $abbr) {
        if (mb_strtoupper($v) === $long || preg_match(napLegalFormRegex($abbr), $v, $m) && trim(str_replace($m[0], '', $v), '. ') === '') return $abbr;
    }
    return $v;
}

/**
 * Sprowadza wartość pola do postaci zapisywanej w bazie i sprawdza ją.
 * @return array{0:string,1:?string} [wartość, komunikat błędu]. Pusta wartość jest zawsze poprawna (kompletność ocenia napState).
 */
function napNormalizeField(string $field, $value): array {
    if (!is_scalar($value)) $value = '';
    $v = mb_scrub((string)$value, 'UTF-8');
    if ($field === 'facts') {
        $v = trim(preg_replace("/\n{3,}/", "\n\n", preg_replace('/[^\S\n]+/u', ' ', str_replace(["\r\n", "\r"], "\n", $v))));
        return [$v, mb_strlen($v) > 6000 ? 'Fakty o firmie: maksymalnie 6000 znaków.' : null];
    }
    $v = trim(preg_replace('/[\p{Z}\p{Cc}\p{Cf}]+/u', ' ', $v));
    if ($v === '') return ['', null];
    if ($field === 'legal_form') $v = napLegalForm($v);

    $limits = ['name' => 200, 'short_name' => 200, 'legal_form' => 40, 'street' => 200, 'city' => 120, 'gmina' => 120, 'powiat' => 120, 'phone' => 40, 'email' => 200];
    if (isset($limits[$field]) && mb_strlen($v) > $limits[$field]) return [$v, NAP_FIELDS[$field] . ": maksymalnie {$limits[$field]} znaków."];
    if (preg_match('~</?[a-z!][^>]*>~i', $v)) return [$v, NAP_FIELDS[$field] . ': usuń znaczniki HTML.'];
    if (napHasPlaceholder($v)) return [$v, NAP_FIELDS[$field] . ': usuń znacznik w nawiasie kwadratowym.'];

    switch ($field) {
        case 'name':
            return [$v, mb_strlen($v) < 2 ? 'Nazwa firmy jest za krótka.' : null];
        case 'nip':
            $v = preg_replace('/^PL|[\s\-.]/i', '', $v);
            return [$v, napNipValid($v) ? null : 'NIP jest nieprawidłowy: suma kontrolna się nie zgadza.'];
        case 'regon':
            $v = preg_replace('/[\s\-]/', '', $v);
            // Rejestry dopełniają REGON jednostki głównej pięcioma zerami, które nie mają zgodnej sumy kontrolnej
            if (strlen($v) === 14 && str_ends_with($v, '00000')) $v = substr($v, 0, 9);
            return [$v, napRegonValid($v) ? null : 'REGON jest nieprawidłowy: ma mieć 9 lub 14 cyfr i zgodną sumę kontrolną.'];
        case 'krs':
            $v = preg_replace('/^KRS:?|[\s\-]/i', '', $v);
            if (!preg_match('/^\d{1,10}$/', $v) || (int)$v === 0) return [$v, 'Numer KRS jest nieprawidłowy: ma mieć 10 cyfr.'];
            return [str_pad($v, 10, '0', STR_PAD_LEFT), null];
        case 'postal_code':
            if (preg_match('/^(\d{2})[\s\-–]*(\d{3})$/u', $v, $m)) return ["$m[1]-$m[2]", null];
            return [$v, 'Kod pocztowy ma mieć format 00-000.'];
        case 'city':
            return [$v, preg_match('/^\p{L}[\p{L}\p{N}\s.\'()-]*$/u', $v) ? null : 'Miejscowość: podaj samą nazwę, bez kodu i ulicy.'];
        case 'voivodeship':
            $v = mb_strtolower(preg_replace('/^(województwo|woj\.?)\s+/iu', '', $v));
            return [$v, in_array($v, NAP_VOIVODESHIPS, true) ? null : 'Nieznane województwo.'];
        case 'phone':
            $v = preg_replace('/^\(\s*(\+\d{1,3})\s*\)/', '$1', $v);   // "(+48) 600 100 200"
            return [$v, napPhoneDigits($v) !== null ? null : 'Telefon jest nieprawidłowy. Podaj jeden numer, np. 600 100 200.'];
        case 'email':
            $v = mb_strtolower($v);
            return [$v, filter_var($v, FILTER_VALIDATE_EMAIL) ? null : 'Adres e-mail jest nieprawidłowy.'];
        case 'pkd':
            if (preg_match('/^(\d{2})\.?(\d{2})\.?([A-Z])?$/i', $v, $m)) return ["$m[1].$m[2]" . (isset($m[3]) ? '.' . strtoupper($m[3]) : ''), null];
            return [$v, 'Kod PKD podaj w postaci 43.21.Z.'];
        case 'category':
            foreach (napCategories() as $key => [$label]) {
                if ($v === $key || mb_strtolower($v) === mb_strtolower($label)) return [$key, null];
            }
            return [$v, 'Nieznana branża.'];
        case 'target_url':
            if (!napUrlValid($v)) return [$v, 'URL docelowy musi zaczynać się od http:// lub https:// i zawierać poprawną domenę.'];
            return [$v, napUrlIsCatalog($v) ? 'URL docelowy nie może prowadzić do katalogu firm.' : null];
    }
    return [$v, null];
}

/** Czy dwie wartości pola znaczą to samo (wielkość liter, odstępy i zapis numerów nie mają znaczenia). */
function napSameValue(string $field, string $a, string $b): bool {
    if ($a === $b) return true;
    if ($field === 'phone') {
        $da = napPhoneDigits($a);
        return $da !== null && $da === napPhoneDigits($b);
    }
    if ($field === 'target_url') return rtrim($a, '/') === rtrim($b, '/');
    if ($field === 'street') {
        // "ul. Krochmalna 58 lok. 71" = "Krochmalna 58/71"
        $s = fn($x) => preg_replace(['/^ul(\.\s*|\s+)/u', '~(?<=[\d\p{L}])\s*(?:lok\.?|m\.|/)\s*(?=\d)~u', '/\s+/u'], ['', '/', ' '], trim(mb_strtolower($x)));
        return $s($a) === $s($b);
    }
    $n = fn($s) => trim(preg_replace(['/\.\s+/u', '/\s+/u'], ['.', ' '], mb_strtolower($s)));
    return $n($a) === $n($b);
}

// ── Stan danych i blokada publikacji ────────────────────────

/** Odcisk zatwierdzonych danych: każda zmiana pola unieważnia zatwierdzenie, także zmiana wprost w bazie. */
function napHash(array $row): string {
    $values = [];
    foreach (NAP_FIELDS as $f => $_) $values[$f] = (string)($row[$f] ?? '');
    return sha1(json_encode($values, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
}

/**
 * Stan danych klienta na podstawie wiersza client_nap (null = brak wiersza).
 * @return array{state:string, missing:string[]} missing = etykiety pól, których brakuje lub są błędne
 */
function napState(?array $row): array {
    $filled = false;
    $missing = [];
    foreach (NAP_FIELDS as $f => $label) {
        $v = (string)($row[$f] ?? '');
        if ($v !== '') $filled = true;
        if (($v === '' && in_array($f, NAP_REQUIRED, true)) || ($v !== '' && napNormalizeField($f, $v)[1] !== null)) $missing[] = $label;
    }
    if (($row['category'] ?? '') === '' && napCategoryForPkd((string)($row['pkd'] ?? '')) === null) $missing[] = 'Branża lub PKD';

    if (!$filled) return ['state' => 'brak', 'missing' => $missing];
    if ($missing) return ['state' => 'niepelne', 'missing' => $missing];
    $approved = !empty($row['approved_at']) && !empty($row['approved_hash']) && hash_equals((string)$row['approved_hash'], napHash($row));
    return ['state' => $approved ? 'gotowe' : 'do_zatwierdzenia', 'missing' => []];
}

/** JEDYNE miejsce rozstrzygające, czy wpis klienta wolno opublikować: komplet danych zatwierdzony przez człowieka. */
function napClientIsReady(int $clientId): bool {
    return napState(napRow($clientId))['state'] === 'gotowe';
}

// ── Odczyt i zapis ──────────────────────────────────────────

class NapException extends RuntimeException {
    public array $errors;
    public int $status;
    public function __construct(string $message, int $status = 400, array $errors = []) {
        parent::__construct($message);
        $this->status = $status;
        $this->errors = $errors;
    }
}

function napRow(int $clientId): ?array {
    $stmt = getDb()->prepare('SELECT * FROM client_nap WHERE client_id = :id');
    $stmt->bindValue(':id', $clientId, SQLITE3_INTEGER);
    return $stmt->execute()->fetchArray(SQLITE3_ASSOC) ?: null;
}

function napClient(int $clientId): array {
    $stmt = getDb()->prepare('SELECT id, name, domain, color FROM clients WHERE id = :id');
    $stmt->bindValue(':id', $clientId, SQLITE3_INTEGER);
    $row = $stmt->execute()->fetchArray(SQLITE3_ASSOC);
    if (!$row) throw new NapException('Nie ma takiego klienta.', 404);
    return $row;
}

/** Wszyscy klienci ze stanem danych (lista i eksport). */
function napClientList(): array {
    $res = getDb()->query('SELECT c.id, c.name AS client_name, c.domain, n.* FROM clients c
        LEFT JOIN client_nap n ON n.client_id = c.id ORDER BY c.name COLLATE NOCASE');
    $out = [];
    while ($r = $res->fetchArray(SQLITE3_ASSOC)) $out[] = $r + napState($r);
    return $out;
}

function napTransaction(callable $fn) {
    $db = getDb();
    $db->exec('BEGIN IMMEDIATE');
    try {
        $result = $fn();
        $db->exec('COMMIT');
        return $result;
    } catch (Throwable $e) {
        $db->exec('ROLLBACK');
        throw $e;
    }
}

/** Zapis kompletu pól. $approval: 'keep' (jeśli dane bez zmian), 'approve'. Zakłada otwartą transakcję. */
function napWrite(int $clientId, ?array $old, array $values, array $sources, ?array $proposal, array $user, bool $approve = false): void {
    $db = getDb();
    $row = [];
    foreach (NAP_FIELDS as $f => $_) $row[$f] = (string)($values[$f] ?? '');
    $row['sources'] = json_encode((object)array_intersect_key($sources, array_filter($row, fn($v) => $v !== '')), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $row['proposal'] = $proposal ? json_encode($proposal, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    $row['version'] = (int)($old['version'] ?? 0) + 1;
    $row['updated_by'] = (string)$user['name'];
    $row['updated_at'] = gmdate('Y-m-d H:i:s');
    $hash = napHash($row);
    $keep = !$approve && $old && !empty($old['approved_at']) && $old['approved_hash'] === $hash;
    $row['approved_by'] = $approve ? (int)$user['id'] : ($keep ? $old['approved_by'] : null);
    $row['approved_by_name'] = $approve ? (string)$user['name'] : ($keep ? $old['approved_by_name'] : '');
    $row['approved_at'] = $approve ? gmdate('Y-m-d H:i:s') : ($keep ? $old['approved_at'] : null);
    $row['approved_hash'] = $approve || $keep ? $hash : null;

    $cols = array_keys($row);
    $sql = $old
        ? 'UPDATE client_nap SET ' . implode(', ', array_map(fn($c) => "$c = :$c", $cols)) . ' WHERE client_id = :client_id'
        : 'INSERT INTO client_nap (client_id, ' . implode(', ', $cols) . ') VALUES (:client_id, :' . implode(', :', $cols) . ')';
    $stmt = $db->prepare($sql);
    $stmt->bindValue(':client_id', $clientId, SQLITE3_INTEGER);
    foreach ($row as $c => $v) $stmt->bindValue(":$c", $v, $v === null ? SQLITE3_NULL : (is_int($v) ? SQLITE3_INTEGER : SQLITE3_TEXT));
    if (!$stmt->execute()) throw new RuntimeException('Nie udało się zapisać danych klienta.');
}

function napDecode(?string $json): array {
    $d = json_decode((string)$json, true);
    return is_array($d) ? $d : [];
}

/**
 * Województwo według kodu pocztowego albo null, gdy kod go nie rozstrzyga. Kody nie pokrywają się dokładnie
 * z granicami województw, więc wynik jest tylko podpowiedzią dla człowieka.
 */
function napVoivodeshipForPostalCode(string $code): ?string {
    if (!preg_match('/^\d{2}-\d{3}$/', $code)) return null;
    // Prefiksy dzielone między województwa: decydują trzy cyfry
    static $split = [
        '08' => ['mazowieckie' => '1234', 'lubelskie' => '5'],
        '19' => ['podlaskie' => '12', 'warmińsko-mazurskie' => '345'],
        '26' => ['świętokrzyskie' => '012', 'łódzkie' => '3', 'mazowieckie' => '456789'],
        '27' => ['mazowieckie' => '13', 'świętokrzyskie' => '2456'],
        '34' => ['małopolskie' => '124567', 'śląskie' => '3'],
        '38' => ['podkarpackie' => '124567', 'małopolskie' => '3'],
        '47' => ['opolskie' => '123', 'śląskie' => '4'],
        '67' => ['lubuskie' => '134', 'dolnośląskie' => '2'],
        '76' => ['zachodniopomorskie' => '01', 'pomorskie' => '2'],
        '77' => ['pomorskie' => '123', 'wielkopolskie' => '4'],
        '82' => ['pomorskie' => '1245', 'warmińsko-mazurskie' => '3'],
        '89' => ['kujawsko-pomorskie' => '1245', 'wielkopolskie' => '3', 'pomorskie' => '6'],
        '96' => ['łódzkie' => '12', 'mazowieckie' => '35'],
    ];
    static $ranges = [
        'mazowieckie' => [[0, 9]], 'warmińsko-mazurskie' => [[10, 14]], 'podlaskie' => [[15, 18]], 'lubelskie' => [[20, 24]],
        'świętokrzyskie' => [[25, 25], [28, 29]], 'małopolskie' => [[30, 33]], 'podkarpackie' => [[35, 37], [39, 39]], 'śląskie' => [[40, 44]],
        'opolskie' => [[45, 46], [48, 49]], 'dolnośląskie' => [[50, 59]], 'wielkopolskie' => [[60, 64]], 'lubuskie' => [[65, 66], [68, 69]],
        'zachodniopomorskie' => [[70, 75], [78, 78]], 'pomorskie' => [[80, 81], [83, 84]], 'kujawsko-pomorskie' => [[85, 88]], 'łódzkie' => [[90, 95], [97, 99]],
    ];
    $prefix = substr($code, 0, 2);
    if (isset($split[$prefix])) {
        foreach ($split[$prefix] as $v => $digits) if (str_contains($digits, $code[3])) return $v;
        return null;
    }
    foreach ($ranges as $v => $list) foreach ($list as [$from, $to]) if ((int)$prefix >= $from && (int)$prefix <= $to) return $v;
    return null;
}

/**
 * Propozycja województwa z kodu pocztowego. Tylko dla pustego pola i tylko po zmianie kodu, żeby odrzucona nie wracała.
 */
function napSuggestVoivodeship(array $proposal, array $values, string $oldPostalCode): array {
    $changed = $values['postal_code'] !== $oldPostalCode;
    $own = ($proposal['fields']['voivodeship']['source']['type'] ?? '') === 'kod';
    if ($own && ($changed || $values['voivodeship'] !== '')) unset($proposal['fields']['voivodeship']);
    if ($changed && $values['voivodeship'] === '' && !isset($proposal['fields']['voivodeship'])) {
        $v = napVoivodeshipForPostalCode($values['postal_code']);
        if ($v) $proposal['fields']['voivodeship'] = ['value' => $v, 'source' => ['type' => 'kod', 'at' => gmdate('Y-m-d H:i:s')]];
    }
    return $proposal;
}

/** Usuwa z propozycji pola już zgodne z danymi. Pusta propozycja = null, chyba że $keepNotes i są w niej uwagi z pobierania. */
function napPruneProposal(array $proposal, array $values, array $rejected = [], bool $keepNotes = false): ?array {
    foreach ($proposal['fields'] ?? [] as $f => $p) {
        if (in_array($f, $rejected, true) || napSameValue($f, (string)$p['value'], (string)($values[$f] ?? ''))) unset($proposal['fields'][$f]);
    }
    $notes = $keepNotes && (!empty($proposal['warnings']) || !empty($proposal['rejected']));
    return empty($proposal['fields']) && !$notes ? null : $proposal;
}

/**
 * Zapis z formularza. $version = wersja, którą użytkownik widział: chroni przed zatwierdzeniem danych zmienionych w międzyczasie.
 */
function napSave(int $clientId, array $input, int $version, array $user, bool $approve = false, array $rejected = []): void {
    napClient($clientId);
    $errors = [];
    $values = [];
    foreach (NAP_FIELDS as $f => $_) {
        [$values[$f], $err] = napNormalizeField($f, $input[$f] ?? '');
        if ($err) $errors[$f] = $err;
    }
    if ($errors) throw new NapException('Popraw zaznaczone pola.', 422, $errors);

    napTransaction(function () use ($clientId, $values, $version, $user, $approve, $rejected) {
        $old = napRow($clientId);
        if ((int)($old['version'] ?? 0) !== $version) throw new NapException('Dane tego klienta zmieniły się w międzyczasie. Otwórz formularz ponownie.', 409);
        $sources = napDecode($old['sources'] ?? null);
        $proposal = napDecode($old['proposal'] ?? null);
        foreach ($values as $f => $v) {
            if ($old && $old[$f] === $v) continue;
            $p = $proposal['fields'][$f] ?? null;
            $sources[$f] = $p && napSameValue($f, (string)$p['value'], $v)
                ? $p['source']
                : ['type' => 'reczne', 'by' => $user['name'], 'at' => gmdate('Y-m-d H:i:s')];
        }
        if ($approve) {
            $missing = napState($values)['missing'];
            if ($missing) throw new NapException('Nie można zatwierdzić. Uzupełnij: ' . implode(', ', $missing) . '.', 422);
        }
        $proposal = napSuggestVoivodeship($proposal, $values, (string)($old['postal_code'] ?? ''));
        napWrite($clientId, $old, $values, $sources, napPruneProposal($proposal, $values, $rejected), $user, $approve);
    });
}

/**
 * Dane z zewnątrz (strona klienta, KRS, CSV). Puste pola niezatwierdzonego rekordu są uzupełniane od razu,
 * wartości różniące się od istniejących i wszystkie zmiany w danych zatwierdzonych trafiają do propozycji.
 *
 * @param array $fields [pole => ['value' => string, 'source' => ['type' => www|krs|csv, 'url' => ...]]]
 * @return array{filled:string[], proposed:string[], invalid:array<string,string>}
 */
function napMerge(int $clientId, array $fields, array $user, array $meta = [], bool $overwrite = false): array {
    napClient($clientId);
    return napTransaction(function () use ($clientId, $fields, $user, $meta, $overwrite) {
        $old = napRow($clientId);
        $approved = $old && napState($old)['state'] === 'gotowe';
        $values = [];
        foreach (NAP_FIELDS as $f => $_) $values[$f] = (string)($old[$f] ?? '');
        $sources = napDecode($old['sources'] ?? null);
        $proposal = napDecode($old['proposal'] ?? null);
        $out = ['filled' => [], 'proposed' => [], 'invalid' => []];
        foreach ($fields as $f => $item) {
            if (!isset(NAP_FIELDS[$f])) continue;
            [$v, $err] = napNormalizeField($f, $item['value'] ?? '');
            if ($v === '') continue;
            if ($err) { $out['invalid'][$f] = $err; continue; }
            if (napSameValue($f, $values[$f], $v)) { unset($proposal['fields'][$f]); continue; }
            $source = ($item['source'] ?? []) + ['at' => gmdate('Y-m-d H:i:s')];
            if ($overwrite || ($values[$f] === '' && !$approved)) {
                $values[$f] = $v;
                $sources[$f] = $source;
                unset($proposal['fields'][$f]);
                $out['filled'][] = $f;
            } else {
                $proposal['fields'][$f] = ['value' => $v, 'source' => $source];
                $out['proposed'][] = $f;
            }
        }
        $before = $proposal['fields']['voivodeship'] ?? null;
        $proposal = napSuggestVoivodeship($proposal, $values, (string)($old['postal_code'] ?? ''));
        if (isset($proposal['fields']['voivodeship']) && $proposal['fields']['voivodeship'] !== $before) $out['proposed'][] = 'voivodeship';
        if ($out['filled'] || $out['proposed'] || $meta) {
            napWrite($clientId, $old, $values, $sources, napPruneProposal($meta + $proposal, $values, [], true), $user);
        }
        return $out;
    });
}

// ── CSV ─────────────────────────────────────────────────────

/** Apostrof przed znakiem, od którego Excel zacząłby formułę. Numer telefonu z plusem zostaje bez zmian. */
function napCsvCell(string $v): string {
    return preg_match('/^[=+\-@\t\r]/', $v) && !preg_match('/^\+[\d\s]+$/', $v) ? "'" . $v : $v;
}

function napCsvExport(): string {
    $h = fopen('php://temp', 'r+');
    fwrite($h, "\xEF\xBB\xBF");
    fputcsv($h, array_merge(['client_id', 'domain', 'stan', 'zatwierdzil', 'zatwierdzono'], array_keys(NAP_FIELDS)), ';', '"', '');
    foreach (napClientList() as $r) {
        $line = [$r['id'], $r['domain'], NAP_STATES[$r['state']], $r['state'] === 'gotowe' ? $r['approved_by_name'] : '', $r['state'] === 'gotowe' ? $r['approved_at'] : ''];
        foreach (NAP_FIELDS as $f => $_) $line[] = (string)($r[$f] ?? '');
        fputcsv($h, array_map(fn($v) => napCsvCell((string)$v), $line), ';', '"', '');
    }
    rewind($h);
    return stream_get_contents($h);
}

/**
 * Parsuje CSV: UTF-8 (z BOM lub bez) albo Windows-1250, separator ; , lub tabulator, pola w cudzysłowach mogą mieć wiele linii.
 * @return array lista wierszy [kolumna => wartość, '_line' => nr wiersza danych]
 */
function napCsvParse(string $raw): array {
    if (str_starts_with($raw, "\xEF\xBB\xBF")) $raw = substr($raw, 3);
    if (!mb_check_encoding($raw, 'UTF-8')) $raw = (string)iconv('CP1250', 'UTF-8//IGNORE', $raw);
    $raw = str_replace(["\r\n", "\r"], "\n", $raw);
    $first = strtok($raw, "\n");
    if ($first === false) throw new NapException('Plik CSV jest pusty.');
    $counts = [';' => substr_count($first, ';'), ',' => substr_count($first, ','), "\t" => substr_count($first, "\t")];
    arsort($counts);
    $sep = (string)array_key_first($counts);

    $h = fopen('php://temp', 'r+');
    fwrite($h, $raw);
    rewind($h);
    $header = array_map(fn($c) => mb_strtolower(trim((string)$c)), fgetcsv($h, null, $sep, '"', '') ?: []);
    if (!in_array('client_id', $header, true) && !in_array('domain', $header, true)) throw new NapException('Brak kolumny client_id lub domain. Pobierz eksport, żeby zobaczyć układ kolumn.');
    if (!array_intersect($header, array_keys(NAP_FIELDS))) throw new NapException('Plik nie ma żadnej kolumny z danymi firmy. Pobierz eksport, żeby zobaczyć układ kolumn.');
    if (count($header) !== count(array_unique($header))) throw new NapException('Nagłówek CSV ma powtórzone kolumny.');
    $rows = [];
    for ($n = 1; ($cols = fgetcsv($h, null, $sep, '"', '')) !== false; $n++) {
        if ($cols === [null] || implode('', $cols) === '') continue;
        $row = ['_line' => $n];
        foreach ($header as $i => $name) $row[$name] = preg_replace("/^'(?=[=+\-@])/", '', trim((string)($cols[$i] ?? '')));
        $rows[] = $row;
    }
    if (!$rows) throw new NapException('Plik CSV nie ma wierszy z danymi.');
    return $rows;
}

/**
 * Import CSV. Bez $apply tylko podgląd skutków. Puste komórki niczego nie kasują. Import nigdy nie zatwierdza danych.
 * $overwrite = zgoda użytkownika na nadpisanie wartości różniących się od obecnych; bez zgody trafiają do propozycji.
 */
function napCsvImport(string $raw, array $user, bool $apply, bool $overwrite): array {
    $byId = $byDomain = [];
    foreach (napClientList() as $c) {
        $byId[(int)$c['id']] = $c;
        $byDomain[strtolower(preg_replace('/^www\./i', '', $c['domain']))][] = $c;
    }
    $out = ['rows' => 0, 'filled' => 0, 'changed' => 0, 'unchanged' => 0, 'errors' => []];
    $seen = [];
    foreach (napCsvParse($raw) as $row) {
        $line = 'Wiersz ' . $row['_line'];
        $domain = strtolower(preg_replace('~^(https?://)?(www\.)?|/.*$~i', '', $row['domain'] ?? ''));
        $client = null;
        if (($row['client_id'] ?? '') !== '') {
            $client = ctype_digit($row['client_id']) ? ($byId[(int)$row['client_id']] ?? null) : null;
            if ($client && $domain !== '' && $domain !== strtolower(preg_replace('/^www\./i', '', $client['domain']))) {
                $out['errors'][] = "$line: client_id {$row['client_id']} to {$client['domain']}, a w pliku jest $domain. Pominięto.";
                continue;
            }
        } elseif ($domain !== '') {
            $found = $byDomain[$domain] ?? [];
            if (count($found) > 1) { $out['errors'][] = "$line: domena $domain pasuje do kilku klientów, podaj client_id. Pominięto."; continue; }
            $client = $found[0] ?? null;
        }
        if (!$client) { $out['errors'][] = "$line: nie ma klienta " . ($domain ?: 'o id ' . ($row['client_id'] ?? '')) . '. Pominięto.'; continue; }
        if (isset($seen[$client['id']])) { $out['errors'][] = "$line: klient {$client['domain']} jest w pliku drugi raz. Pominięto."; continue; }
        $seen[$client['id']] = true;

        $fields = [];
        $changes = 0;
        foreach (NAP_FIELDS as $f => $label) {
            [$v, $err] = napNormalizeField($f, $row[$f] ?? '');
            if ($v === '') continue;
            if ($err) { $out['errors'][] = "$line ({$client['domain']}): $err Pole pominięto."; continue; }
            $cur = (string)($client[$f] ?? '');
            if (napSameValue($f, $cur, $v)) continue;
            $changes++;
            $out[$cur === '' ? 'filled' : 'changed']++;
            $fields[$f] = ['value' => $v, 'source' => ['type' => 'csv', 'by' => $user['name']]];
        }
        $out['rows']++;
        if (!$changes) { $out['unchanged']++; continue; }
        if ($apply) napMerge((int)$client['id'], $fields, $user, [], $overwrite);
    }
    return $out;
}
