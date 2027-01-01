# Instrukcje dla Copilota

Stosuj poniższe zasady przy każdym zadaniu dotyczącym tego repozytorium.

## Pamięć i role

- Na początku zadania przeczytaj `.github/memory/architecture-decisions.md`, `.github/memory/known-pitfalls.md`, `.github/memory/lessons-learned.md` i `.github/memory/ux-patterns.md`; przed zakończeniem PR dopisz zweryfikowane, przydatne w przyszłości wnioski, bez danych użytkowników i sekretów.
- Dla selektorów i przepływów sprawdź `.github/memory/architecture-map.md`; przed zmianą UI/PWA przejdź `.github/memory/world-class-checklist.md`.
- **UX Surgeon:** sprawdza Prawo 3 Sekund, hierarchię Bento, dostępność i cele dotykowe co najmniej 44 × 44 px.
- **QA Sentinel:** weryfikuje zachowanie w czterech konfiguracjach Playwright, kontrast, brak błędów konsoli oraz regresje.
- **I18n Guardian:** sprawdza kompletność i spójność 14 języków oraz brak tekstów interfejsu poza systemem tłumaczeń.
- **Perf Architect:** bada wolne LTE, budżet zasobów, leniwe ładowanie OCR oraz wersjonowanie i bezpieczeństwo cache PWA.
- Role są procedurami przeglądu, nie niezależnymi agentami ani gwarancją automatycznego wykonania; stosuj je do właściwego zakresu zmian.

## Mapa architektury

Szczegóły selektorów DOM, kluczy pamięci przeglądarki i wersjonowania PWA są w `.github/memory/architecture-map.md`; checklistę audytu znajdziesz w `.github/memory/world-class-checklist.md`.
Rejestr selektorów i modeli kalkulatorów jest w `.github/memory/calculator-specs.md`, a procedury diagnostyczne CSS, i18n, OCR i PWA w `.github/memory/self-healing-playbook.md`.

- `index.html` — lekka powłoka UI (topbar, nawigacja, mounty partiali, podpięcia skryptów/styli).
- `partials/*.html` — modułowe sekcje UI ładowane asynchronicznie (`login`, zakładki, admin, disclaimer).
- `css/style.css` — komplet stylów (mobile-first, responsywność, układ kart/zakładek, kolory, spacing, klasy pomocnicze `hidden`, `danger`, badge itp.).
- `js/data.js` — wyłącznie stałe domenowe (`DEFAULT_CONFIG`, lista wspieranych języków).
- `locales/*.json` — 14 słowników i18n, ładowanych per aktywny język.
- `js/ocr.js` — pipeline OCR (kolejka obrazów, preprocess canvas, ładowanie Tesseract z fallbackami CDN, ekstrakcja danych ze screenshotów).
- `js/calculators.js` — logika kalkulatorów ekonomii/rozwoju konta (punkty, leczenie, budowa, VIP, truegold, war academy, magazyn itd.).
- `js/calc-configs.js` — deklaratywne konfiguracje kalkulatorów (inputy, preset/mnożniki/progi, format wyniku).
- `js/calc-engine.js` — lekki renderer/runner kalkulatorów oparty na konfiguracjach.
- `js/battle.js` — logika kalkulatorów bojowych i taktycznych (symulacje starć, rally, porównania, narzędzia PvP/KvK).
- `js/app.js` — bootstrap aplikacji i orkiestracja UI (async partiale, i18n `setLang`, przełączanie zakładek, profil, panel admina, zapis/odczyt danych).
- `scripts/i18n-sync.js` — CLI do parity-check i synchronicznego dodawania kluczy we wszystkich 14 locale.
- `docs/kingshot-mechanics.md` — obowiązkowa dokumentacja referencyjna i jedyne źródło prawdy dla matematyki gry oraz mechanik kalkulatorów/symulatorów.
- `.github/workflows/check-site.yml` — workflow CI uruchamiany na `push`/`pull_request`; szybkie kontrole integralności + automatyczne testy Playwright smoke.

## Projekt

- To „DOA • Kingshot Nexus Pro” — statyczna aplikacja webowa hostowana na GitHub Pages.
- Używaj czystego HTML, CSS i JavaScript. Nie dodawaj backendu ani zależności wymagających backendu.

## UX kalkulatorów

- Każdy kalkulator projektuj tak, aby był zrozumiały dla zwykłego gracza.
- Przy każdym polu wejściowym dodaj krótki opis, podpowiedź, tooltip lub placeholder wyjaśniający, co wpisać i gdzie znaleźć tę wartość w Kingshot.
- Wyniki przedstawiaj czytelnie, prostym językiem i z wyraźnym wyróżnieniem podsumowania.
- Przy każdej zmianie UI lub kalkulatora stosuj automatycznie standardy i zakres audytu `.github/agents/product-designer.md` (Product Designer & Market Benchmark Critic), bez wymagania dodatkowych wskazówek od użytkownika.
- **Player-Eye UX Critic (reguła stała):** przed zakończeniem każdego zadania UI/UX wykonaj audyt z perspektywy nowego gracza mobilnego: zero blokujących sticky/fixed overlayów, natychmiastowy feedback OCR po dodaniu zrzutu, krystalicznie jasny przepływ 3 kroków i brak wizualnego clutteru.
- **TITAN-NEXUS-V30.3 (reguła permanentna):** każda przyszła zmiana musi być audytowana oczami gracza „first-time mobile” (zasada 3 sekund), z zerową tolerancją dla clutteru, blockerów viewportu oraz opóźnionego feedbacku OCR.
- **TITAN-NEXUS-V30.4 OMEGA Player-Eye (reguła permanentna):** każdy audyt UX musi obejmować macierz 4 urządzeń (375×667, 430×932, 768×1024, 1440×900), 14 języków z kontrolą RTL (ar), limit CLS `<= 0.05`, brak poziomego overflow (`scrollWidth <= innerWidth`), brak clippingu zakładek/przycisków, cele dotykowe `>= 40px` i brak fixed/sticky blockerów przekraczających `12%` viewportu.
- **V30.4 Scanner & QA stress (reguła stała):** scanner musi zachować natychmiastowy feedback po uploadzie, przejść stress multi-screenshot na wolnym 3G, wygenerować wynik Mini-Andrzej i poprawny eksport PNG Karty Dowódcy (1200×630), a PWA musi przejść scenariusz offline. Audyt ma działać na `?preview=1` w istniejącym `npx playwright test` CI.

## Twarde zasady jasności i kalkulatorów

- **Prawo 3 sekund:** gracz ma zrozumieć cel ekranu i następny krok w 3 sekundy. Unikaj żargonu, ścian tekstu i formularzy pokazujących naraz kilkanaście pól.
- **Układ Input → Wynik → Akcja:** użyj krótkiego nagłówka i jednego prostego zdania objaśniającego. Pokaż na wierzchu 2–4 najważniejsze pola; pozostałe umieść w `<details class="ux-advanced">`. Wyróżnij duży kafelek wyniku z liczbami `tabular-nums` i przyciskiem kopiowania wyniku na czat gry.
- **Nie dodawaj nowych kalkulatorów.** Uprość, wyjaśnij i popraw działanie istniejących narzędzi; nie rozbudowuj produktu o kolejne kalkulatory.
- Przed commitem zmian uruchom pełną bramkę: `node scripts/validate-game-math.js`, `node scripts/i18n-sync.js --check`, `node scripts/audit-ux-clarity.js` oraz `npx playwright test`. Nie pomijaj istniejących kontroli ani nie uznawaj brakującego skryptu za zaliczenie.

## Walidacja danych

- Waliduj wszystkie dane wejściowe przed obliczeniami i zabezpieczaj obliczenia przed pustymi lub nieprawidłowymi wartościami.
- Kalkulatory nie mogą wyświetlać `NaN`, `undefined` ani `Infinity`, ani zwracać ujemnych wyników wskutek pustych lub błędnych pól.
- W razie błędnych danych pokaż graczowi zrozumiały komunikat zamiast nieprawidłowego wyniku.

## Struktura kodu

- Utrzymuj logikę w osobnych modułach w `js/`, a style w plikach w `css/`.
- Nie umieszczaj całej logiki aplikacji w jednym pliku `index.html`.
- Dopasowuj zmiany do istniejącej struktury projektu i nie duplikuj logiki bez potrzeby.

## Responsywność

- Projektuj mobile-first — większość graczy korzysta ze strony na telefonie.
- Wszystkie elementy muszą mieścić się na ekranie smartfona bez poziomego przewijania.

## Język i lokalizacja

- Domyślnym językiem interfejsu oraz komentarzy w kodzie jest polski.
- Zachowuj poprawne działanie przełącznika języków; nowe teksty interfejsu uwzględniaj w istniejącym mechanizmie lokalizacji.

## Żelazna zasada nr 7

7. **100% Wielojęzyczności:** Każdy nowy tekst, przycisk, komunikat błędu czy opis musi być od razu dodany do systemu tłumaczeń i przetłumaczony na wszystkie 14 języków w `locales/*.json`. Zabronione jest wpisywanie tekstów na sztywno po polsku lub angielsku w HTML/JS.

8. **Wersjonowanie zasobów:** Przy każdej zmianie w plikach CSS lub JS podbijaj parametr wersji (`?v=...`) w `index.html`, aby przeglądarki na telefonach zawsze pobierały najnowszą wersję zamiast starej z pamięci podręcznej.

9. **Brama PR — testy obowiązkowe:** Przed otwarciem KAŻDEGO Pull Requesta agent MUSI:
   - uruchomić lokalny serwer HTTP dla repozytorium,
   - uruchomić testy Playwright (`npx playwright test`),
   - uruchomić i zaliczyć pełny test behawioralny `tests/full-ux-audit.spec.js`,
   - zaliczyć test ikony pomocy `?` oraz test E2E z symulacją wolnego LTE,
   - zaliczyć kontrolę spójności wszystkich 14 języków (`node scripts/i18n-sync.js --check`),
   - potwierdzić brak regresji w widoku mobilnym `390x844` i desktopowym `1280x800`.
  Żadna zmiana nie może zostać oddana bez przejścia 100% tego zestawu testów E2E i kontroli języków.

10. **Rozszerzanie audytu behawioralnego:** Każdy nowy przycisk, kontrolka stanu, akcja OCR, przepływ eksportu/importu, zakładka lub funkcja UX musi dostać nową asercję w `tests/full-ux-audit.spec.js` w tym samym PR. Zmiana funkcjonalności bez aktualizacji audytu behawioralnego jest niedopuszczalna.

## Controlled Self-Healing Feedback Loop

Każda zmiana kodu musi przejść tę pętlę w podanej kolejności:

1. **Implement** — wprowadź zmianę i dodaj/zmodyfikuj testy behawioralne dla zmienionego zachowania.
2. **Run checks** — uruchom `npx playwright test` (w tym `tests/full-ux-audit.spec.js`) oraz `node scripts/i18n-sync.js --check`.
3. **Diagnose failures** — odczytaj konkretne komunikaty błędów i ustal ich przyczynę.
4. **Self-fix** — popraw wyłącznie problemy wynikające z bieżącej zmiany.
5. **Re-verify** — po każdej poprawce ponownie uruchom oba checki.

**Hard Credit Circuit Breaker:** `MAX_RETRIES = 2`. Po pierwszym nieudanym uruchomieniu wolno wykonać najwyżej dwie próby samodzielnej poprawki. Jeśli check nadal nie przechodzi po drugiej próbie, natychmiast przerwij pętlę; nie ponawiaj bez końca. W opisie PR podaj dokładne diagnostyki: nazwę nieudanego checka, komunikat błędu i istotny kontekst.

**Brak automatycznych pętli CI:** `.github/workflows/kingshot-intel.yml` może wyłącznie tworzyć lub aktualizować GitHub Issues z etykietą `auto-intel`. Nie może automatycznie uruchamiać implementacji ani workflow prowadzących do kolejnych wywołań CI. Implementację propozycji intel rozpoczyna wyłącznie człowiek po jawnym przypisaniu.

## Bezpieczne automatyzacje GitHub

- Issue z etykietą `auto-intel` nigdy nie może być automatycznie przypisane, uruchomione ani dispatchowane przez zdarzenie harmonogramu. Działanie Copilota wymaga jawnego przypisania przez człowieka; automatyzacja może jedynie potwierdzić takie przypisanie.
- Workflow z uprawnieniami zapisu nie może checkoutować ani wykonywać kodu z pull requesta. Jeśli workflow musi uruchomić skrypt, używa zaufanej wersji z domyślnej gałęzi repozytorium.
- Automatyczne scalanie jest dozwolone tylko dla zweryfikowanego autora Copilot z gałęzią w tym samym repozytorium, po potwierdzeniu bieżących SHA pull requesta i zakończonego sukcesem checka dla tych dokładnych SHA. Nie obchodź branch protection ani wymaganych kontroli; używaj API scalania, które egzekwuje zasady repozytorium.
- Nie publikuj surowych logów, trace’ów ani komunikatów mogących zawierać sekrety. W komentarzach i issue umieszczaj wyłącznie bezpieczne podsumowania i odnośnik do właściwego przebiegu workflow.

## CREDIT & TOKEN CONSERVATION RULES (STRICT)

1. **Surgical Reads Only:** NIE czytaj całych folderów, wszystkich 14 plików `locales/*.json` ani niepowiązanych `partials/*.html`; czytaj tylko dokładnie wymagane pliki i zakresy.
2. **Scripted i18n Edits:** NIE edytuj ręcznie wszystkich 14 locale; używaj `node scripts/i18n-sync.js` do parity i dodawania kluczy.
3. **Config Over Boilerplate:** Nowe kalkulatory/presety dodawaj deklaratywnie w `js/calc-configs.js`, bez duplikowania HTML/JS.
4. **Minimal Diffs & Concise Thinking:** Wprowadzaj małe, celowane diffy i nie przepisuj niezmienionych funkcji.
5. **Single-Pass Verification:** Po zakończeniu zmian uruchamiaj `node scripts/i18n-sync.js --check` i testy Playwright jako pojedynczą bramę walidacji.

## Specjalistyczne zasady inżynieryjne

- **Audyt matematyki gry:** `docs/kingshot-mechanics.md` jest jedynym źródłem prawdy. Współdzielone wzory utrzymuj w `js/game-math.js`; zmiany walki, formacji, rajdów, leczenia, przyspieszeń i braków zasobów muszą mieć deterministyczne asercje w `scripts/validate-game-math.js`. Zabezpieczaj nieprawidłowe wejście przed `NaN`, `Infinity` i ujemnymi wynikami; nie dopisuj niezweryfikowanych kosztów ani bonusów.
- **Wydajność i PWA:** cache’uj wyłącznie statyczne zasoby samej aplikacji i używaj wersjonowanego cache Service Workera. Nie cache’uj profili ani innych danych użytkownika; zewnętrzne silniki i dane OCR pozostają poza precache, a Tesseract jest ładowany dopiero po rozpoczęciu skanowania. Audytuj mobilny overflow, cele dotykowe (min. 40 px), błędy konsoli oraz działanie przy offline/LTE.

## Nienaruszalne standardy produktu DOA Nexus

- **Design AAA, mobile-first:** buduj czyste hierarchie wizualne, zapewniaj oddech i spójną typografię oraz stosuj dopracowane karty dark-slate/glass. Unikaj ścian tekstu, systemowych `window.alert()` / `window.confirm()`, powielonych przycisków i zduplikowanych pasków nawigacji. Używaj dostępnych, lokalizowanych toastów i własnych dialogów.
- **Zero śmieci i zero mocków:** usuwaj martwy HTML/CSS po zastępowanych przepływach. Nigdy nie pokazuj wymyślonych profili ani danych przykładowych jako prawdziwych wyników. Rozróżniaj pusty stan, jawnie uruchamiany tryb Demo oraz realne dane użytkownika; realny audyt wymaga danych.
- **Wartość w jednym kliknięciu:** każdy ekran ma szybko odpowiadać na konkretne pytanie gracza: gdzie traci zasoby, co ulepszyć teraz i czy jest gotowy na KvK, Bear Trap lub SvS. Pokazuj werdykt i następny krok przed szczegółami.
- **Bezwzględna brama Playwright:** przed otwarciem PR uruchom E2E dla 390×844 i 1280×800. Napraw każdy wykryty błąd układu, ucięty przycisk, nieprzetłumaczony lub błędny tekst, stary element UI i niedziałający kalkulator; PR otwieraj dopiero po zielonych testach.

## AAA visual system

- Treat `#090d16` as the obsidian canvas and elevated surfaces as translucent dark-tactical glass: `rgba(18, 26, 43, 0.82)`, `backdrop-filter: blur(12px)`, and a crisp `1px solid rgba(255, 255, 255, 0.08)` border.
- Reserve semantic rarity accents for Mythic red `#ff4d4f`, Legendary gold `#f5b041`, Epic purple `#a855f7`, and Rare blue `#3b82f6`. Keep contrast accessible and use rarity color as a cue, not as the only label.
- Use tabular numerals for counters, timers, resource totals, and deltas. Keep helper copy to two lines; favor concise labels, badges, and progress indicators over explanatory paragraphs.
- Give each screen one visually dominant gold/cyan-gradient primary action, with a subtle `scale(0.98)` press state. Use smooth progress fills and clear color-coded “Ready to Upgrade”, “Bottleneck”, and “Optimal” statuses.
- Maintain at least `16px` card padding and `12px` vertical rhythm. Keep mobile navigation fixed to the bottom with a thumb-friendly target and a restrained active-state glow; verify layouts at `390x844` and `1280x800`.
- Preserve the project's data-integrity and localization rules: do not invent player or game data, and route all user-facing copy through all 14 locale files.
