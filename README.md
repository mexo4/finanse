# Finanse – prywatna aplikacja do zarządzania finansami osobistymi

Aplikacja PWA (React + TypeScript + Vite) działająca na komputerze z Windows i na iPhonie,
hostowana na GitHub Pages, z danymi w IndexedDB (offline) i opcjonalną synchronizacją przez Supabase.
Inspirowana funkcjonalnością aplikacji „Finanse – wydatki i budżet”, z własnym kodem i własnym wyglądem.

## Funkcje

- **Pulpit**: saldo kont (wliczanych do sumy) i suma wszystkich kont, przychody / wydatki / bilans okresu,
  wykres wydatków w czasie, wykres pierścieniowy kategorii, ostatnie operacje, nadchodzące płatności,
  płatności do potwierdzenia, budżety miesiąca. Okres: dzień / tydzień (domyślnie) / miesiąc / rok / dowolny zakres.
  Kliknięcie kafelka, słupka lub kategorii otwiera pasujące transakcje.
- **Konta**: dowolna liczba (bankowe, oszczędnościowe, gotówka, inwestycyjne, bieżące, inne), waluta, saldo początkowe,
  kolor i ikona, opis, archiwizacja, opcja „nie wliczaj do salda”. Saldo zawsze liczone z historii operacji.
  Szczegóły konta z wykresem salda z 90 dni i historią.
- **Transakcje**: przychód, wydatek, przelew między własnymi kontami (także między walutami), data i opcjonalna godzina,
  kategoria/podkategoria, tytuł, opis, oznaczenia. Dodawanie, edycja, usuwanie z potwierdzeniem (i „Cofnij”),
  duplikowanie, wyszukiwanie, filtry (daty, konta, kategorie, rodzaj, kwota, oznaczenie), sortowanie, grupowanie po dniach,
  eksport widocznej listy do CSV.
- **Kategorie**: wydatków i przychodów, ikona, kolor, podkategorie (2 poziomy), edycja, archiwizacja,
  usuwanie tylko nieużywanych, historia kategorii z 12 miesięcy.
- **Wykresy i raporty**: struktura wydatków/przychodów (z drążeniem w podkategorie), zmiany w czasie,
  porównanie z poprzednim okresem, średnia dzienna, największe operacje, przepływy pieniężne, bilans narastający,
  saldo w czasie; filtr kont.
- **Regularne płatności**: dziennie / tygodniowo / miesięcznie / rocznie (z interwałem, np. co 2 tygodnie),
  data startu i końca, wstrzymywanie, tryb automatyczny lub z potwierdzeniem, uzupełnianie zaległych terminów
  po okresie offline, ochrona przed duplikatami.
- **Budżety**: miesięczne limity kategorii (stałe lub na konkretny miesiąc), paski postępu, próg ostrzeżenia, przekroczenia.
- **Ustawienia**: motyw jasny/ciemny/automatyczny, format daty, waluta domyślna i kursy walut, eksport CSV i JSON,
  import kopii z walidacją (scalenie lub zastąpienie), automatyczne migawki lokalne, dane demonstracyjne (oznaczone, usuwalne),
  usunięcie wszystkich danych.
- **Synchronizacja**: logowanie e-mail + hasło (Supabase Auth), wysyłanie zmian i pobieranie zmian z innych urządzeń,
  stan synchronizacji, ponawianie, rozwiązywanie konfliktów.
- **PWA**: instalacja na ekranie początkowym iPhone'a, działanie offline, powiadomienie o nowej wersji.

## Decyzje architektoniczne

| Decyzja | Uzasadnienie |
|---|---|
| Kwoty jako liczby całkowite w groszach (`src/lib/money.ts`) | Brak błędów zaokrągleń; parsowanie tekstu bez liczb zmiennoprzecinkowych; przeliczenia walut na `BigInt`. |
| Daty jako `YYYY-MM-DD` w strefie Europe/Warsaw (`src/lib/dates.ts`) | Operacja „z wtorku” zawsze jest z wtorku – niezależnie od strefy urządzenia i zmiany czasu. |
| IndexedDB (Dexie) jako lokalne źródło prawdy | Działanie offline, natychmiastowy zapis, reaktywny interfejs. |
| Jeden model danych (`src/db/types.ts`) lokalnie i zdalnie | W Supabase rekordy są przechowywane w kolumnie `jsonb` jednej tabeli `records`; logika finansowa istnieje tylko raz (`src/lib/finance.ts`). |
| Saldo liczone z historii | Nie ma osobnego pola salda, które mogłoby się rozjechać z operacjami. |
| Usuwanie jako „tombstone” bez danych | Usunięcie synchronizuje się na inne urządzenia; treść rekordu nie zostaje na serwerze. |
| Konflikty: „nowsza zmiana wygrywa” (per rekord) | Wymuszane po stronie serwera w funkcji `sync_push` – starsza wersja nigdy nie nadpisze nowszej. |
| Deterministyczne ID płatności cyklicznych (`rec_<id>_<data>`) | Dwa urządzenia offline nie utworzą duplikatu tej samej płatności. |
| `HashRouter` | Odświeżenie dowolnego ekranu na GitHub Pages działa bez przekierowań 404. |
| CSP, brak analityki, cache tylko zasobów statycznych | Dane finansowe nie trafiają do zewnętrznych usług poza Twoim projektem Supabase. |

## Struktura katalogów

```
src/
  lib/        logika czysta: pieniądze, daty, finanse/raporty, płatności cykliczne, budżety, walidacja, CSV
  db/         IndexedDB (Dexie), zapis z walidacją, dane startowe, kopie/import, płatności cykliczne, demo
  sync/       klient Supabase, scalanie (LWW), silnik synchronizacji
  state/      dostawca danych (reaktywne zapytanie), preferencje urządzenia
  components/ elementy interfejsu (formularze, wykresy, listy, nawigacja)
  pages/      ekrany
supabase/
  schema.sql          schemat bazy, RLS, funkcje
  tests/rls_test.sql  test izolacji danych
tests/
  unit/  Vitest (logika, baza, symulacja synchronizacji)
  e2e/   Playwright (ścieżki użytkownika, komputer + iPhone, offline)
.github/workflows/deploy.yml  budowanie i publikacja na GitHub Pages
```

## Komendy

```bash
npm install                 # instalacja zależności
npm run dev                 # uruchomienie lokalne: http://localhost:5173
npm test                    # testy jednostkowe (Vitest)
npx playwright install chromium   # jednorazowo – przeglądarka do testów E2E
npm run e2e                 # testy E2E (buduje aplikację i uruchamia podgląd)
npm run typecheck           # kontrola typów
npm run build               # build produkcyjny do katalogu dist/
npm run preview             # podgląd buildu: http://localhost:4173
npm run icons               # ponowne wygenerowanie ikon z public/logo.svg
```

Aby otworzyć wersję deweloperską na iPhonie w tej samej sieci Wi-Fi: `npm run dev -- --host` i wejdź na adres IP komputera
(tryb offline i instalacja PWA działają w pełni dopiero po HTTPS, czyli na GitHub Pages).

## Konfiguracja Supabase (synchronizacja) – krok po kroku

Bez Supabase aplikacja działa w pełni lokalnie (na każdym urządzeniu osobno) i wyraźnie pokazuje „Tylko lokalnie”.

1. Załóż bezpłatne konto na <https://supabase.com> i utwórz nowy projekt (region np. Frankfurt – `eu-central-1`).
2. W projekcie otwórz **SQL Editor → New query**, wklej całą zawartość `supabase/schema.sql` i kliknij **Run**.
3. (Zalecane) Wklej i uruchom `supabase/tests/rls_test.sql`. Wynik powinien zakończyć się wierszem `RLS OK`.
4. **Authentication → Sign In / Providers → Email**: pozostaw włączone logowanie e-mailem i hasłem.
   Na czas zakładania konta możesz wyłączyć „Confirm email” albo potwierdzić adres linkiem z wiadomości.
5. **Authentication → URL Configuration**: ustaw **Site URL** na adres aplikacji, np.
   `https://<twoj-login>.github.io/<nazwa-repozytorium>/` (link w e-mailu potwierdzającym prowadzi właśnie tam).
6. **Project Settings → API / API Keys**: skopiuj **Project URL** i klucz **publiczny** (`anon` lub `publishable`).
   **Nigdy nie używaj klucza `service_role` / `secret`** – aplikacja odrzuci taki klucz.
7. Podaj te wartości aplikacji – jedną z dwóch metod:
   - **w GitHub** (zalecane, działa na wszystkich urządzeniach): repozytorium → **Settings → Secrets and variables → Actions →
     zakładka Variables** → dodaj `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY`, potem uruchom ponownie wdrożenie;
   - **w aplikacji**: ekran **Synchronizacja** → formularz konfiguracji (zapisywane tylko na tym urządzeniu).
   - lokalnie: skopiuj `.env.example` do `.env.local` i uzupełnij.
8. W aplikacji wejdź w **Synchronizacja → Utwórz konto** (e-mail + hasło, min. 10 znaków), potem zaloguj się
   tym samym kontem na drugim urządzeniu.
9. Po utworzeniu konta **wyłącz rejestrację nowych użytkowników**: Authentication → Sign In / Providers →
   „Allow new users to sign up” = wyłączone. Aplikacja jest jednoosobowa.

Klucz `anon`/`publishable` jest publiczny z założenia (trafia do kodu strony); dostęp do danych chronią logowanie i RLS.

**Aktualizacja bazy:** projekty utworzone przed dodaniem szablonów i reguł wymagają jednorazowego uruchomienia
`supabase/migrations_002_templates_rules.sql` w SQL Editorze. Bez tego serwer odrzuca szablony i reguły – aplikacja
pokaże to na pulpicie i w **Synchronizacja**, a pozostałe dane nadal się synchronizują.

**Gdy na jednym urządzeniu brakuje danych z drugiego:**
1. Sprawdź na obu urządzeniach ekran **Synchronizacja**: czy jesteś zalogowany tym samym kontem i czy nie ma błędu.
   Na iPhonie aplikacja z ekranu początkowego ma osobną sesję niż Safari – zaloguj się w niej.
2. Porównaj „Wersja aplikacji” na dole tego ekranu; starszą wersję zaktualizuj (komunikat „Dostępna nowa wersja”
   albo zamknięcie i ponowne otwarcie aplikacji).
3. Użyj **Pobierz wszystko ponownie** – aplikacja pobierze pełną kopię danych z serwera (bez duplikatów).

## Publikacja na GitHub Pages – krok po kroku

1. Utwórz repozytorium na GitHubie (może być prywatne przy planie, który na to pozwala; w darmowym planie Pages wymaga publicznego
   repozytorium – w kodzie nie ma żadnych danych ani sekretów).
2. W katalogu projektu:
   ```bash
   git init -b main
   git add .
   git commit -m "Pierwsza wersja aplikacji Finanse"
   git remote add origin https://github.com/<twoj-login>/<nazwa-repozytorium>.git
   git push -u origin main
   ```
3. Repozytorium → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Każde wypchnięcie do `main` uruchamia workflow `.github/workflows/deploy.yml`: instalacja, testy jednostkowe, build
   z poprawnym `base` (`/<nazwa-repozytorium>/`) i publikacja. Adres: `https://<twoj-login>.github.io/<nazwa-repozytorium>/`.
5. (Opcjonalnie) dodaj zmienne Supabase jak w punkcie 7 powyżej i uruchom workflow ponownie (**Actions → Deploy → Run workflow**).

## Instalacja na iPhonie

Otwórz adres aplikacji w **Safari** → **Udostępnij** → **Do ekranu początkowego** → **Dodaj**. Uruchamiaj z ikony „Finanse”.
Po zainstalowaniu zaloguj się w aplikacji (sesja PWA jest oddzielna od Safari).

## Ograniczenia PWA na iPhonie (ważne)

- **Brak działania w tle.** Płatności cykliczne księgują się dopiero po otwarciu aplikacji (wtedy uzupełniane są wszystkie zaległe terminy).
  Synchronizacja również działa tylko przy otwartej aplikacji.
- **Brak przypomnień / powiadomień.** iOS wspiera Web Push tylko dla zainstalowanych PWA i wymaga serwera wysyłającego powiadomienia –
  ta aplikacja go nie ma, dlatego funkcja „Przypomnienia” z aplikacji referencyjnej nie została zaimplementowana.
  Zaległe płatności „z potwierdzeniem” są widoczne na pulpicie.
- **Usuwanie danych przez Safari.** Strony niezainstalowane mogą stracić dane po ok. 7 dniach bez użycia. Zainstaluj aplikację
  na ekranie początkowym i włącz synchronizację – wtedy dane są bezpieczne na serwerze.
- Aktualizacja aplikacji pojawia się po ponownym otwarciu (komunikat „Dostępna jest nowa wersja”).
- Dane PWA są oddzielone od Safari – logowanie i dane lokalne w Safari nie są widoczne w zainstalowanej aplikacji i odwrotnie.

## Waluty

Każde konto ma własną walutę. Raporty i suma sald są przeliczane na walutę domyślną według kursów wpisanych ręcznie
w Ustawieniach (aplikacja nie pobiera kursów z internetu – brak zależności od zewnętrznych usług).
Przelew między kontami w różnych walutach zapisuje obie kwoty (wysłaną i otrzymaną), więc salda są zawsze dokładne.

## Bezpieczeństwo i prywatność

- RLS na tabeli `records`: każdy użytkownik widzi i modyfikuje wyłącznie własne wiersze; rola anonimowa nie ma dostępu.
- Funkcja `sync_push` działa z uprawnieniami wywołującego (RLS obowiązuje), ma limit paczki i rozmiaru rekordu.
- W repozytorium nie ma sekretów; klucz `service_role` nie jest nigdzie używany.
- Content-Security-Policy w wersji produkcyjnej; brak skryptów z zewnętrznych domen, brak analityki.
- Service worker cache'uje tylko zasoby aplikacji – nigdy odpowiedzi API ani danych.
- Wylogowanie z opcją usunięcia danych z urządzenia; ochrona przed mieszaniem danych dwóch kont na jednym urządzeniu.
- Pełne usunięcie danych z serwera: w SQL Editorze (jako zalogowany użytkownik przez API) funkcja `purge_my_data()`,
  albo usunięcie użytkownika w Authentication → Users (wiersze usuwają się kaskadowo).
