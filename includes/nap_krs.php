<?php
/**
 * NAP: dane firmy z publicznego API KRS (bez klucza). Numer KRS wystarcza, rejestr (P lub S) ustalamy próbą.
 */
require_once __DIR__ . '/nap.php';

const NAP_KRS_URL = 'https://api-krs.ms.gov.pl/api/krs/OdpisAktualny/%s?rejestr=%s&format=json';

/** @return array{0:int,1:string} [kod HTTP (0 = brak połączenia), treść] */
function napKrsHttp(string $url): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_HTTPHEADER => ['Accept: application/json']]);
    $body = curl_exec($ch);
    $code = curl_errno($ch) ? 0 : (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    return [$code, (string)$body];
}

/** KRS podaje wszystko wielkimi literami. Skróty bez samogłosek i liczby rzymskie zostają wielkie. Wynik i tak zatwierdza człowiek. */
function napKrsCase(string $s): string {
    $s = trim(preg_replace('/\s+/u', ' ', $s));
    if ($s !== mb_strtoupper($s)) return $s;
    $first = true;
    return preg_replace_callback('/[\p{L}\p{N}]+/u', function ($m) use (&$first) {
        $w = $m[0];
        $wasFirst = $first;
        $first = false;
        if (preg_match('/^(I|II|III|IV|VI|VII|VIII|IX|XI|XII|XX|XXI)$/', $w) && !($w === 'I' && !$wasFirst)) return $w;
        if (!$wasFirst && preg_match('/^(I|W|Z|ZE|NA|DO|DLA|POD|NAD|PRZY|OD|IM|O)$/u', $w)) return mb_strtolower($w);
        if (mb_strlen($w) > 1 && !preg_match('/[AEIOUYĄĘÓ\d]/u', $w)) return $w;
        return mb_convert_case($w, MB_CASE_TITLE, 'UTF-8');
    }, $s);
}

function napKrsLegalForms(): array {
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

/**
 * Odpis aktualny na pola NAP. Brakujące dane = brak klucza w wyniku.
 * @return array<string,string>
 */
function napKrsParse(array $json): array {
    $d1 = $json['odpis']['dane']['dzial1'] ?? null;
    if (!is_array($d1) || empty($d1['danePodmiotu']['nazwa'])) throw new NapException('KRS zwrócił odpis w nieznanym układzie.', 502);
    $str = fn($v) => is_scalar($v) ? trim((string)$v) : '';
    $p = $d1['danePodmiotu'];
    $addr = $d1['siedzibaIAdres']['adres'] ?? [];
    $seat = $d1['siedzibaIAdres']['siedziba'] ?? [];
    $out = ['krs' => $str($json['odpis']['naglowekA']['numerKRS'] ?? '')];

    $full = mb_strtoupper(preg_replace('/\s+/u', ' ', $str($p['nazwa'])));
    $short = $full;
    $suffix = '';
    foreach (napKrsLegalForms() as $long => $abbr) {
        if (str_ends_with($short, $long)) {
            $short = rtrim(mb_substr($short, 0, -mb_strlen($long)), ' ,-–');
            $suffix = $abbr;
            break;
        }
    }
    $short = $short !== '' ? napKrsCase($short) : '';
    $out['short_name'] = trim(str_replace(['"', '„', '”'], '', $short));
    $out['name'] = trim($short . ' ' . $suffix);
    $form = mb_strtoupper($str($p['formaPrawna'] ?? ''));
    $out['legal_form'] = napKrsLegalForms()[$form] ?? mb_strtolower($form);
    $out['nip'] = $str($p['identyfikatory']['nip'] ?? '');
    $out['regon'] = napNormalizeField('regon', $str($p['identyfikatory']['regon'] ?? ''))[0];

    $city = $str($addr['miejscowosc'] ?? '') ?: $str($seat['miejscowosc'] ?? '');
    $number = $str($addr['nrDomu'] ?? '') . ($str($addr['nrLokalu'] ?? '') !== '' ? '/' . $str($addr['nrLokalu']) : '');
    $street = napKrsCase(preg_replace('/^UL\.?\s+/iu', '', $str($addr['ulica'] ?? '')));
    $out['street'] = $number === '' ? '' : trim(($street !== '' ? $street : ($city !== '' ? napKrsCase($city) : '')) . ' ' . $number);
    $out['postal_code'] = $str($addr['kodPocztowy'] ?? '');
    $out['city'] = napKrsCase($city);
    $out['voivodeship'] = mb_strtolower($str($seat['wojewodztwo'] ?? ''));
    $strip = fn(string $v) => napKrsCase(preg_replace('/^(M\.\s*ST\.|M\.|GM\.)\s*/iu', '', $v));
    $out['gmina'] = $strip($str($seat['gmina'] ?? ''));
    $powiat = $str($seat['powiat'] ?? '');
    $out['powiat'] = preg_match('/(SKI|CKI|DZKI)$/u', $powiat) ? mb_strtolower($powiat) : $strip($powiat);
    $out['email'] = mb_strtolower($str($d1['siedzibaIAdres']['adresPocztyElektronicznej'] ?? ''));

    $main = $json['odpis']['dane']['dzial3']['przedmiotDzialalnosci']['przedmiotPrzewazajacejDzialalnosci'][0] ?? null;
    if ($main && preg_match('/^\d{2}$/', $str($main['kodDzial'] ?? '')) && preg_match('/^\d{2}$/', $str($main['kodKlasa'] ?? ''))) {
        $out['pkd'] = $main['kodDzial'] . '.' . $main['kodKlasa'] . ($str($main['kodPodklasa'] ?? '') !== '' ? '.' . $main['kodPodklasa'] : '');
    }
    return array_filter($out, fn($v) => $v !== '');
}

/** @param callable|null $http (url) => [kod, treść], podstawiany w testach */
function napKrsFetch(string $krs, ?callable $http = null): array {
    [$krs, $err] = napNormalizeField('krs', $krs);
    if ($krs === '' || $err) throw new NapException($err ?: 'Podaj numer KRS.', 422);
    foreach (['P', 'S'] as $register) {
        $url = sprintf(NAP_KRS_URL, $krs, $register);
        [$code, $body] = ($http ?? 'napKrsHttp')($url);
        if ($code === 200) {
            $json = json_decode($body, true);
            if (!is_array($json)) throw new NapException('KRS zwrócił nieczytelną odpowiedź. Spróbuj ponownie.', 502);
            return ['fields' => napKrsParse($json), 'url' => $url];
        }
        if ($code !== 404 && $code !== 204) throw new NapException($code ? "API KRS odpowiada kodem HTTP $code. Spróbuj później." : 'Brak połączenia z API KRS. Spróbuj później.', 502);
    }
    throw new NapException("Nie ma podmiotu o numerze KRS $krs.", 404);
}

/** Uzupełnia dane klienta z KRS. Bez podanego numeru bierze zapisany, a gdy go brak, zaproponowany. */
function napKrsClient(int $clientId, string $krs, array $user, ?callable $http = null): array {
    $row = napRow($clientId);
    if (trim($krs) === '') $krs = ($row['krs'] ?? '') ?: (string)(napDecode($row['proposal'] ?? null)['fields']['krs']['value'] ?? '');
    $r = napKrsFetch($krs, $http);
    $nip = $row['nip'] ?? '';
    if ($nip !== '' && isset($r['fields']['nip']) && $r['fields']['nip'] !== $nip) {
        throw new NapException("Ten KRS należy do firmy „{$r['fields']['name']}” z NIP {$r['fields']['nip']}, a klient ma NIP $nip. Nic nie zmieniono, sprawdź oba numery.", 409);
    }
    $fields = [];
    foreach ($r['fields'] as $f => $v) $fields[$f] = ['value' => $v, 'source' => ['type' => 'krs', 'url' => $r['url']]];
    return napMerge($clientId, $fields, $user);
}
