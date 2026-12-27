# NAP: katalogi firm i dane klientów

Zakładka `?page=nap`. Klienci dostają wpisy z danymi firmy i linkiem dofollow w katalogach firm: statycznych serwisach z osobnego generatora (repo `katalogi-firm`, baza MariaDB, to samo konto serwera). Kreator wpisów i publikacja jeszcze nie istnieją; tabela `nap_entries` jest na nie przygotowana.

## Pliki

| Plik | Rola |
|---|---|
| `includes/nap.php` | pola, walidacja, stan danych, zapis, propozycje, CSV |
| `includes/nap_catalogs.php` | odczyt bazy katalogów, lista `nap_sites` |
| `includes/nap_fetch.php` | pobieranie strony klienta, Claude, kontrola wyniku |
| `includes/nap_krs.php` | API KRS |
| `api/nap-sites.php`, `api/nap-clients.php` | endpointy |
| `pages/nap.php`, sekcja „NAP” na końcu `assets/js/app.js` | widok |
| `tests/nap-test.php` | testy: `php tests/nap-test.php` (własna baza tymczasowa, bez sieci i klucza) |

## Blokada publikacji

`napClientIsReady($clientId)` to jedyne miejsce, które rozstrzyga, czy wpis klienta wolno opublikować. Każda ścieżka publikacji ma ją wywołać po stronie serwera.

Stany (`napState`):

| Stan | Znaczenie |
|---|---|
| `brak` | żadne pole nie jest wypełnione |
| `niepelne` | brakuje pola wymaganego albo wartość jest błędna |
| `do_zatwierdzenia` | komplet, bez aktualnego zatwierdzenia |
| `gotowe` | komplet zatwierdzony przez człowieka |

Wymagane: nazwa, NIP, ulica, kod, miejscowość, województwo, telefon, URL docelowy oraz branża albo PKD, z którego branża wynika. To te same wymagania, które ma `client_validate()` w silniku katalogów. **Zmieniając jedną stronę, zmień drugą**, podobnie listę branż (`napCategories()` = `taxonomy_definition()`).

Zatwierdzenie zapisuje osobę, czas i `approved_hash` wszystkich pól. Każda zmiana pola, także wprost w bazie, unieważnia zatwierdzenie. Kolumna `version` chroni przed zatwierdzeniem danych, które zmieniły się po otwarciu formularza (HTTP 409).

## Skąd biorą się dane

Dane ze strony, KRS i CSV przechodzą przez `napMerge()`:
- puste pole niezatwierdzonego rekordu jest uzupełniane od razu,
- wartość inna niż obecna oraz każda zmiana w danych zatwierdzonych trafia do `proposal` i czeka na przyjęcie albo odrzucenie w formularzu,
- źródło każdego pola jest w `sources` (typ, adres, czas).

**Strona klienta.** Strona główna ze stopką oraz po jednej podstronie: kontakt, o firmie, regulamin lub polityka prywatności (tam zwykle jest NIP). Claude zwraca wartości ze wskazaniem podstrony (structured output), a `napVerifyExtraction()` odrzuca te, których na niej nie ma. Branża jest klasyfikacją, więc nie jest tak sprawdzana. Województwa strony zwykle nie podają, patrz niżej.

Pobieranie dopuszcza tylko http/https na portach 80 i 443 oraz publiczne adresy IP. Przekierowania są obsługiwane ręcznie i sprawdzane tak samo, a połączenie idzie na sprawdzony adres (`CURLOPT_RESOLVE`). Limity: 12 s i 3 MB na stronę, 50 s na klienta.

Masowe pobieranie prowadzi przeglądarka, po jednym kliencie (bez `bin/worker.php`). Zamknięcie karty je przerywa. Gdy na stronie jest numer KRS, od razu uzupełnia dane rejestrowe.

**Województwo z kodu pocztowego.** Gdy pole jest puste, a kod pocztowy się zmienił, do `proposal` trafia podpowiedź (źródło `kod`). Nigdy nie jest wpisywana sama, bo kody nie pokrywają się dokładnie z granicami województw. Prefiksy dzielone między województwa (np. 26, 96) rozstrzygają trzy cyfry, a nierozpoznany kod nie daje podpowiedzi. Tabelę w `napVoivodeshipForPostalCode()` sprawdzono na próbce publicznego spisu kodów (GeoNames przez zippopotam.us). Dane z KRS lub ze strony zastępują podpowiedź.

**KRS.** `https://api-krs.ms.gov.pl`, bez klucza, najpierw rejestr P, potem S. Gdy NIP z KRS różni się od NIP klienta, nic nie jest zapisywane: w regulaminach sklepów często widnieje KRS operatora płatności.

**CSV.** Układ jak w eksporcie; wymagane `client_id` lub `domain`. Puste komórki niczego nie kasują. Najpierw podgląd, potem import; nadpisanie istniejących wartości wymaga zaznaczenia zgody. Import nigdy nie zatwierdza danych.

## Katalogi

Lista jest w `nap_sites`, **nie w `sites`**: tamtą tabelę kilkanaście miejsc traktuje jako listę WordPressów. Pięć startowych katalogów dodaje migracja, jednorazowo.

Dodanie kolejnego nie wymaga zmian w kodzie: po pierwszym buildzie generator rejestruje serwis w swojej tabeli `sites`, a „Dodaj katalog” proponuje go do dodania. Użytkownik podaje profil stylu opisów.

Dostęp do bazy katalogów: plik `.env` generatora (`DB_DSN`, `DB_USER`, `DB_PASS`), domyślnie `~/katalogi/.env`. Inną ścieżkę ustawia administrator w oknie „Dodaj katalog” (`settings.nap_env_path`). Panel tylko czyta. Gdy baza nie odpowiada, zakładka pokazuje komunikat i działa dalej. Liczba firm pochodzi z kolumny `sites.companies_count` (migracja 004 silnika); bez niej widać „-”.

Usunięcie klienta z panelu kasuje jego dane NAP, ale zostawia `nap_entries`: wpis w katalogu nadal istnieje i trzeba go usunąć świadomie. Katalogu z wpisami nie da się usunąć, można go wyłączyć.
