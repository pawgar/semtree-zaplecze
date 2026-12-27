# NAP: katalogi firm, dane klientów i wpisy

Zakładka `?page=nap`. Klienci dostają wpisy z danymi firmy i linkiem dofollow w katalogach firm: statycznych serwisach z osobnego generatora (repo `katalogi-firm`, baza MariaDB, to samo konto serwera). Zakładki: Katalogi, Dane klientów, Gdzie jest link; przycisk „Dodaj wpis” otwiera kreator.

## Pliki

| Plik | Rola |
|---|---|
| `includes/nap.php` | pola, walidacja, stan danych, zapis, propozycje, CSV |
| `includes/nap_catalogs.php` | odczyt bazy katalogów, lista `nap_sites` |
| `includes/nap_fetch.php` | pobieranie strony klienta, Claude, kontrola wyniku |
| `includes/nap_krs.php` | API KRS |
| `includes/nap_descriptions.php` | teksty linków, kontrola opisu, generator (Claude) |
| `includes/nap_entries.php` | szkice, wysyłka do kolejki `jobs`, wyniki, widok i CSV |
| `api/nap-sites.php`, `api/nap-clients.php`, `api/nap-entries.php` | endpointy |
| `pages/nap.php`, sekcja „NAP” na końcu `assets/js/app.js` | widok |
| `tests/nap-test.php`, `tests/nap-entries-test.php` | testy: `php tests/nap-test.php`, `php tests/nap-entries-test.php` (własne bazy tymczasowe, bez sieci i klucza) |

## Blokada publikacji

`napClientIsReady($clientId)` to jedyne miejsce, które rozstrzyga, czy wpis klienta wolno opublikować. Każda ścieżka publikacji wywołuje ją po stronie serwera (`napRequireReady()`): generowanie, publikacja, aktualizacja, ponowienie. Usunięcie wpisu nie wymaga zatwierdzonych danych.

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

## Opisy

Generator pisze opis z faktów klienta (`facts`) i profilu stylu katalogu. Widzi opisy tej firmy z innych katalogów, żeby ich nie powtarzać. Po błędzie kontroli model dostaje jedną szansę na poprawkę, dalej poprawia człowiek.

`napCheckDescription()` działa tak samo dla tekstu z generatora i po ręcznej edycji, a przed wysyłką uruchamia się jeszcze raz na serwerze. Blokuje publikację, gdy:
- długość jest poza 600–900 znaków (minimum 250, gdy fakty mają mniej niż 450 znaków),
- nie ma dokładnie jednego `[[link]]tekst[[/link]]` albo tekst linku podaje inny adres niż URL docelowy,
- są znaczniki HTML, nawiasy kwadratowe, adres poza linkiem, długie myślniki lub zwroty z `napBannedPhrases()`,
- jest liczba (także słownie) albo nazwa własna, której nie ma w danych klienta,
- podobieństwo do innego opisu wynosi co najmniej 0,30.

Kontrola **nie wykrywa** dopowiedzeń pisanych małą literą i bez liczb. Opis trzeba przeczytać przed publikacją.

**Podobieństwo** (`napSimilarity`): jaka część par sąsiednich słów krótszego tekstu występuje w drugim, bez nazwy firmy, miasta i domeny. Tekst jest porównywany z pozostałymi opisami klienta i opisami innych klientów w tym samym katalogu. W próbie na 25 opisach niezależne teksty miały najwyżej 0,17, a kopie ze zmienionymi 20% słów co najmniej 0,42. Połowa zmienionych słów zwykle wystarcza, żeby zejść poniżej progu.

**Teksty linków** są dwa: w opisie i w polu „Strona internetowa”. Domyślne rotują między nazwą skróconą, domeną i pełną nazwą zależnie od klienta i katalogu; oba można zmienić.

## Wpisy i kolejka katalogów

Kontrakt silnika: `docs/02-wpisy-klientow.md` w repo `katalogi-firm`. Wiersz `nap_entries` ma dwa niezależne stany:

| Kolumna | Wartości |
|---|---|
| `status`: co jest w katalogu | `draft`, `published`, `removed` |
| `job_state`: ostatnie zlecenie | `sending`, `queued`, `saved`, `live`, `build_failed`, `superseded`, `failed` |

Dzięki temu odrzucona aktualizacja nie ukrywa tego, że poprzednia wersja wpisu dalej jest w katalogu.

Zapis idzie do dwóch baz bez wspólnej transakcji: SQLite `sending` z losowym `request_id`, `INSERT` do `jobs` z tym samym `request_id` w payloadzie, SQLite `queued` z numerem zadania. Drugie kliknięcie zobaczy `sending` i nic nie wyśle. Przerwany zapis rozstrzyga `napRefreshEntries()`: szuka zadania po `request_id`, a po 120 s bez wyniku oznacza błąd do ponowienia. Silnik pomija nieznane pole `request_id`; **gdyby zaczął je odrzucać, publikacja stanie**.

`build_failed` nie wymaga ponawiania: następny udany build publikuje wpis, a panel sam to odczyta. Utracone wpisy (np. po przywróceniu kopii bazy) odtwarza z historii `jobs` menu „Odtwórz stan z historii katalogów”.

Wpis jest **nieaktualny**, gdy dane klienta różnią się od kopii z publikacji (`nap_snapshot`). Zmiana samych faktów się nie liczy, bo katalog ich nie dostaje. „Aktualizuj” przy kliencie wysyła wszystkie nieaktualne wpisy z dotychczasowymi opisami i podmienia w linkach starą nazwę lub domenę.

### Karta z importu KRS, bez linku

Firma klienta może już być w katalogu z importu KRS. `napCardsWithoutLink()` wykrywa takie karty kilkoma zapytaniami dla wszystkich klientów naraz (`companies`, `placements`, `client_links`, `page_state`). Dopasowanie jest takie jak w `client_find_company()` silnika: po NIP, a gdy nikt nie ma tego NIP, po KRS firmy zapisanej bez NIP. Zmieniając jedną stronę, zmień drugą. Karta z linkiem i karta innego klienta nie są oznaczane.

W tabeli to stan „karta bez linku”; nie liczy się jako link. „Przejmij i dodaj link” otwiera zwykły kreator, a silnik zachowuje adres karty. Adres pochodzi z `placements.path` albo z listy zbudowanych stron, jeśli pasuje dokładnie jedna; w innym razie odnośnika nie ma. Gdy baza nie odpowiada, widok, kreator i CSV mówią, że kart nie sprawdzono.

`nap_entries.adopted = 1` oznacza wpis, który istniał przed pierwszą publikacją z panelu (`created: false` w wyniku zadania). Usunięcie kasuje wtedy całą kartę (410) i nie przywraca wersji z importu, o czym mówi potwierdzenie.

Dane firmy są w silniku wspólne: dodanie wpisu w innym katalogu zmienia też nazwę, adres i telefon na istniejącej karcie z KRS, ale linku jej nie daje.

Stany odświeża otwarta zakładka (co 10 s, gdy coś jest w toku). Nie ma do tego crona.

## Katalogi

Lista jest w `nap_sites`, **nie w `sites`**: tamtą tabelę kilkanaście miejsc traktuje jako listę WordPressów. Pięć startowych katalogów dodaje migracja, jednorazowo.

Dodanie kolejnego nie wymaga zmian w kodzie: po pierwszym buildzie generator rejestruje serwis w swojej tabeli `sites`, a „Dodaj katalog” proponuje go do dodania. Użytkownik podaje profil stylu opisów.

Dostęp do bazy katalogów: plik `.env` generatora (`DB_DSN`, `DB_USER`, `DB_PASS`), domyślnie `~/katalogi/.env`. Inną ścieżkę ustawia administrator w oknie „Dodaj katalog” (`settings.nap_env_path`). Panel czyta `sites`, `jobs`, `companies`, `placements`, `client_links` i `page_state`, a zapisuje wyłącznie `INSERT` do `jobs`. Gdy baza nie odpowiada, zakładka pokazuje komunikat i działa dalej. Liczba firm pochodzi z kolumny `sites.companies_count` (migracja 004 silnika); bez niej widać „-”.

Usunięcie klienta z panelu kasuje jego dane NAP, ale zostawia `nap_entries`: wpis w katalogu nadal istnieje i trzeba go usunąć świadomie. Katalogu z wpisami nie da się usunąć, można go wyłączyć.
