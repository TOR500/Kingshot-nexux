# Mapa architektury

## Przepływ aplikacji

- `SITE_CONFIG.prelaunchLock` steruje ekranem `#prelaunchScreen`; `?preview=1` zapisuje podgląd w sesji, a `navigator.webdriver` pozwala audytom otworzyć aplikację. To nie jest uwierzytelnianie.
- `index.html` rejestruje Service Workera, ładuje `js/security.js`, `js/data.js` i `js/app.js`, a następnie udostępnia mount `#appScreen`.
- `js/app.js` ładuje `partials/app-screen.html` i partiale ekranów; w obrębie aplikacji cztery główne sekcje używają `.sec[data-tab]`, a nawigacja `.primary-nav .tab[data-section]`.
- Widok audytu to `#tab-audit`; analiza kończy się w `#auditDashboard`, a podsumowanie statusu i eksport są w `#battleStatusTitle`, `#profileNextStepText`, `#copyAllianceReport` i `#downloadCommanderCard`.
- Mini-Andrzej jest montowany z `partials/app-screen.html` w `#miniAndrzej`; `js/app.js` obsługuje routing tematów, plan Wargame i stan `aria-pressed`.
- Przewodnik wydarzeń `#advisorEventSchedule` prowadzi do istniejących kalkulatorów; skrót punktacji wybiera tryb KvK/HoG lub Alliance Mobilization i przywraca zapisane stawki dla danego trybu. Wybór HoG w `[data-unified-event-choice]` i `[data-unified-event-phase]` pokazuje w `[data-event-phase-plan]` kandydatów do rezerwy na podstawie zweryfikowanego, niedemonstracyjnego skanu; powiązanie zasobów z tematyką fazy nie potwierdza punktacji, więc gracz musi sprawdzić aktywne zasady w grze. Inne wydarzenia nie otrzymują uniwersalnego harmonogramu.
- `partials/app-screen.html` umieszcza `#tabScannerMount` jako pierwszy element Command Center, by główny przepływ był widoczny przed Wargame i narzędziami dodatkowymi. `partials/tab-scanner.html` prowadzi od zrzutów w `#dropZone` przez cel `#tacticalGoalSelector` do statusu/planu; `#scanDemoLoad` ładuje jawny, strukturalny profil demo bez obrazów i bez uruchamiania OCR. Przewodnik pokazuje sześć ilustracyjnych ekranów do przechwycenia.
- `js/ocr.js` kolejkuje pliki wyłącznie w pamięci, lokalnie sprawdza ich jakość, a dopiero podczas rozpoznawania pobiera Tesseract i dane językowe z CDN. Odczyty OCR pozostają szkicem do ręcznej weryfikacji; dopiero akcja `#scanApplyVerified` aktualizuje pasujące wejścia kalkulatorów.
- `js/kingshot-codex.js` udostępnia `window.KINGSHOT_CODEX`: nazwy bohaterów z referencji aplikacji, typy wojsk, zakresy gwiazdek/ekwipunku/broni, rangi Chief Gear, wagi kolejki Charmów oznaczone jako model kalkulatora, udokumentowane formacje, `backpackGoalRules` dla pięciu celów i kandydatów rezerwy faz HoG day2/day5. Kandydaci fazy nie potwierdzają punktacji.
- `js/calculators.js` zawiera audyt gracza i narzędzia eventowe; dla matematyki gry źródłem prawdy pozostaje `docs/kingshot-mechanics.md`, a ograniczenia wiedzy opisuje `docs/kingshot-meta-encyclopedia.md`.

## Istotne selektory DOM

- Start i widok: `#appScreen`, `#langSelect`, `#playerView`, `#quickSearchOpen`, `#quickSearchDialog`.
- Profil i audyt: `#profileModeBadge`, `#profileWelcome`, `#manualProfileEditor`, `#auditDashboard`, `#auditFindings`, `#auditShareText`, `#profileNextStepText`.
- Doradca: `#advisorToggle`, `#miniAndrzej`, `#advisorTopics`, `#advisorResult`, `#wargameStage`, `#wargameProfile`, `#wargamePlan`, `#tacticalWhatIf`, `#tacticalWhatIfHero`, `#tacticalWhatIfChange`, `#tacticalWhatIfRun`, `#tacticalWhatIfResult`.
- OCR: `#multiImgInput`, `#dropZone`, `#scanGallery`, `#ocrProgressWrap`, `#scanSummaryBox`, `#detectedFieldsGrid`, `#detectedHeroFields`, `#scanApplyVerified`, `#scanDemoLoad`, `#tacticalGoalSelector`, `#tacticalReadiness`, `#combatReadinessSummary`, `#tacticalCodex`.
- Event i ustawienia: `#ev-*`, `[data-calc-action]`, `#stateSaveBtn`, `#stateExportBtn`, `#stateImportBtn`, `#stateResetBtn`.

## Pamięć przeglądarki

- `sessionStorage` `titan_preview_mode` — sesyjny podgląd aplikacji i przycisk podglądu blokady; nie przechowuje sekretów.
- `doa_lang` — wybrany język; pakiety są pobierane przez `setLang()` i selektory `data-i18n*`.
- `doa_nexus_player_state_v2` — lokalny stan pól i preferencji profilu; nie dodawać go ani innych danych gracza do cache Service Workera.
- Eksport profilu używa formatu JSON v3 i zachowuje zgodność importu v2; obejmuje język, checklistę, historię diagnoz i okno wydarzenia.
- Kod transferowy `DN1:` zawiera ten sam profil jako gzip/Base64; import ma limit skompresowanego i rozpakowanego wejścia, a pole kodu jest wyłączone z utrwalanych pól.
- `doa_onboarding_complete_v1` — ukończenie onboardingu.
- `doa_player_profile_v7` — starszy klucz profilu, usuwany przy resecie.
- `doa_event_rates_{mode}` i `doa_event_mode` — stawki i tryb eventu.
- `doa_player_view_v1` — lokalna preferencja widoczności narzędzi DOA; nie jest uwierzytelnieniem.
- `titan_playstyle_v1` — lokalny wybór roli doradcy (F2P, Low-Spender, Rally Leader, Garrison Captain); reset profilu usuwa go, a oba widoki używają tej samej wartości.
- `doa_advisor_pro_history_v1` — najwyżej pięć lokalnych diagnoz/raportów z ISO UTC; reset profilu usuwa historię.
- `doa_advisor_pro_event_window_v1` — okno wydarzenia jawnie podane przez gracza w UTC, bez domyślnych terminów; reset usuwa okno.
- `sessionStorage` `doa_calc_scenarios_v1:{outputId}` — dwa warianty wyniku i wejść dla istniejącego kalkulatora, z oznaczeniem języka i demo; reset usuwa warianty.
- `doa_calc_favorites_v1` — lokalna lista identyfikatorów ulubionych z 21 istniejących kalkulatorów.
- `doa_calc_history_v1` — maksymalnie 10 lokalnych wpisów: identyfikator kalkulatora, bezpieczne podsumowanie wyniku, znacznik czasu, tryb demo, wejścia kalkulatora i surowe skończone wyniki liczbowe. Nazwy, listy rosterów i listy graczy nie są utrwalane; wspólny `js/unified-advisor.js` waliduje i udostępnia ustrukturyzowane wpisy obu widokom doradcy. Reset profilu usuwa oba klucze.
- `doa_war_room_roster_v1` — wyłącznie lokalna lista maks. 40 zweryfikowanych graczy z kodów `WR1:`; nie przechowuje surowych kodów. `doa_v15_tools_settings_v1` zachowuje lokalną rolę, jawny skład/moc marszu i cel gracza; reset profilu usuwa obie wartości.
- `doa_tactical_snapshot_v16a` przechowuje wyłącznie jawnie zatwierdzone pola OCR/edytowane dane bohaterów, aktualny preset marszu i oznaczenie demo; nie zapisuje obrazów ani surowego tekstu OCR. `doa_tactical_goal_v16a` przechowuje wybór celu; reset profilu usuwa oba klucze.
- `doa_tactical_snapshot_previous_v19` przechowuje poprzedni zweryfikowany snapshot bez trybu demo wyłącznie do porównania zmian; jawne demo usuwa baseline, a reset profilu usuwa oba snapshoty.
- `#accountProgressComparison` porównuje wyłącznie zapisane skany: statystyki bojowe, gwiazdki/ekwipunek bohaterów, Chief Gear, talizmany i zarejestrowane zasoby plecaka. Nie wylicza przyszłych ani planowanych pozostałości.
- `#allCalculatorShortcuts` renderuje lokalizowane skróty do 21 istniejących identyfikatorów `.res`; kieruje przez `quickSearchNavigate()` bez przenoszenia kart ani zmiany zakładek kalkulatorów.
- Skaner pokazuje priorytety plecaka wyłącznie z zatwierdzonego snapshotu i wybranego celu; `js/ocr.js` używa kosztów istniejących modeli kalkulatorów i nie przypisuje zgadywanych celów stopom, materiałowi polerskiemu, planom ani odłamkom bez obsługiwanego kosztu.
- `js/tactical-advisor.js` buduje jawnie nieoptymalną propozycję do pięciu bohaterów wyłącznie ze zweryfikowanego snapshotu i istniejących tagów kodeksu; skupia kandydatów wg `backpackGoalRules`, a oznaczenia pozycji infantry/archer są sugestiami do weryfikacji. Nie wylicza synergii, obrażeń ani bohatera do wymiany. Podgląd `#tacticalWhatIf` nie zapisuje zmian i pokazuje wyłącznie zmianę poziomu; nie prognozuje wzrostu statystyk ani nie przelicza kolejki. `#combatReadinessSummary` porównuje wyłącznie obsługiwane formacje i kompletność danych; hospital risk pozostaje nieoszacowany, bo snapshot nie ma pojemności szpitala ani prognozy rannych.
- `#rallySyncPreview` i kontrolki w `partials/tab-tactics.html` używają trybu, zweryfikowanego snapshotu oraz `KINGSHOT_CODEX` do wstępnego rozkazu. `js/battle.js` koduje tylko tryb, proporcje i trzy różne nazwy bohaterów z kodeksu w nieszyfrowanym formacie `RLY1:` Base64URL; import linku/kodu waliduje schemat, zakresy i role bez zapisywania kodu do profilu. Trzy rekomendacje nie zastępują czterech slotów graczy w istniejącym wywołaniu rajdu.
- `js/v15-tools.js` obsługuje tokeny gotowości Base64/JSON, lokalny War Room i mapę celów. Suma mocy kont korzysta z wpisanej mocy profilu w M; suma mocy marszu uwzględnia wyłącznie oddzielnie wpisane wartości, a wpisy demo nie wchodzą do sum.
- War Room używa `#warRoom`, `#warReadinessCodes`, `#warRoomRows` i `#warRoomExport`; mapa celów używa `#personalGoalRoadmap`, `#goalMetric`, `#goalTarget` i `#goalRoadmapProgress`. Mapa czerpie tylko z mocy profilu albo walidowanych, nie-demo wyników `doa_calc_history_v1`.
- Odczyt raportu głównego i Mini-Andrzeja korzysta z `window.speechSynthesis` w `js/v15-tools.js`; język głosu pochodzi z `document.documentElement.lang`, a brak API pokazuje lokalizowany toast.
- `js/calc-engine.js` dodaje dostępne przyciski pigułek do oznaczonych `data-quick-increment` pól oraz `?` z wyjaśnieniem przypisanym do stabilnego ID wyniku. Nowe klucze i nota stopki prawnej należą do wszystkich 14 słowników.
- `js/calc-engine.js` dekoruje 21 istniejących kart kalkulatorów lekkim samouczkiem SVG/CSS; sterowanie krokami i odtwarzaniem działa bez zewnętrznych multimediów.
- `js/unified-advisor.js` tworzy ten sam lokalizowany werdykt dla Wargame Brain i Mini-Andrzeja; wykrywa wyłącznie jawne braki z obsługiwanych surowych wyników lub znanego odniesienia T11, bez rankingu nieporównywalnych jednostek. Udostępnianie tekstu i PNG korzysta z raportu bez nazw graczy i wyłącznie z `SITE_CONFIG.productionUrl`.
- Mini-Andrzej pokazuje najpierw briefing i ręcznie wybrany event; checklistę i Wargame zwija w `#miniAdvisorTools`, aby zmniejszyć pierwszy ekran mobilny.
- `#titanScenarios` pokazuje zapisane w sesji warianty jednego kalkulatora; `#titanTactics` przenosi referencyjną formację do `#mMode`, bez nadpisywania pojemności marszu.

## Lokalizacja i cache

- `setLang()` w `js/app.js` ładuje `locales/{lang}.json`, aktualizuje `data-i18n`, placeholdery, tytuły i etykiety ARIA oraz odświeża wyniki.
- `doa_lang` jest jedynym źródłem języka startowego po ręcznym wyborze; nowa przeglądarka zaczyna po angielsku, a parametr `?lang=` nie nadpisuje wyboru ani domyślnego języka UI.
- `scripts/i18n-sync.js --set-file <json>` synchronizuje jawnie dostarczone pełne tłumaczenia; `--check` sprawdza parytet.
- `ASSET_VERSION` w `js/app.js` wersjonuje żądania locale, partiali i modułów; analogiczne parametry głównych CSS/JS są w `index.html`.
- `sw.js` precachuje wyłącznie statyczne zasoby aplikacji same-origin pod wersjonowanym `CACHE_NAME`, usuwa stare cache i nie zapisuje danych użytkownika ani zewnętrznych runtime OCR.
- `SITE_CONFIG.productionUrl` pochodzi ze statycznego kanonicznego URL w `index.html`; audyt porównuje z nim wpisy sitemap i adres w robots, niezależnie od lokalnego adresu testowego.

## Pełna mapa modułów produktu

| Plik | Odpowiedzialność |
| --- | --- |
| `index.html` | Powłoka, CSP, viewport iOS, wersjonowane style i bootstrap |
| `css/style.css` | Wszystkie style, tokeny, responsywność, SVG, safe-area i reduced-motion |
| `partials/app-screen.html` | Nawigacja, Mini-Andrzej, centrum dowodzenia i mounty |
| `partials/knowledge-hub.html` | Zwinięte rozdziały wiedzy i przejścia do istniejących narzędzi |
| `partials/tab-audit.html` | Profil, analiza gracza, status, Karta Dowódcy |
| `partials/tab-scanner.html` | Kolejka OCR i przypisanie odczytanych pól |
| `partials/tab-optimizer.html` | Istniejące kalkulatory rozwoju |
| `partials/tab-troops.html` | Istniejące kalkulatory wojska i leczenia |
| `partials/tab-tactics.html` | Istniejące narzędzia bitewne, rajdy i formacje |
| `partials/tab-events.html` | Istniejące kalkulatory wydarzeń i stawek |
| `js/security.js` | Wczesna inicjalizacja zabezpieczeń powłoki |
| `js/site-config.js` | Adres bazowy aplikacji względem skryptu, marka i metadane dokumentu |
| `js/data.js` | Stałe konfiguracji i lista języków |
| `js/app.js` | Publiczny bootstrap, partiale, locale, wyszukiwanie, profil, routing i lokalny zapis |
| `js/game-math.js` | Współdzielone deterministyczne wzory mechanik |
| `js/calculators.js` | Analiza gracza i istniejące obliczenia ekonomiczne/eventowe |
| `js/battle.js` | Istniejące obliczenia bojowe i narzędzia taktyczne |
| `js/calc-configs.js` | Deklaratywne konfiguracje narzędzi |
| `js/calc-engine.js` | Idempotentne UX 21 kart, demo, zaawansowane pola, kopiowanie i scenariusze A/B |
| `js/calc-library.js` | Ulubione, tekstowa historia lokalna i przykładowe presety proporcji użytkownika |
| `js/ocr.js` | Lokalny preprocess i leniwe rozpoznawanie Tesseract |
| `js/kingshot-codex.js` | Referencyjne dane bohaterów, typów wojsk, rang/slotów, formacji oraz jawne reguły kandydatów składu |
| `js/tactical-advisor.js` | Snapshotowe propozycje składu, odpowiedzi Wargame i linie eksportu bez twierdzeń o optimum |
| `js/advisor-pro.js` | Wyszukiwarka synonimów, ostatnie diagnozy, szablony R4/R5 i sprint UTC |
| `js/unified-advisor.js` | Wspólny kontekst profilu i zweryfikowanej historii kalkulatorów dla obu widoków doradcy |
| `js/unified-event.js` | Zegar UTC i ręczny wybór wydarzenia oraz fazy, z przejściem do istniejących kalkulatorów |
| `js/commander-card.js` | Dostępny modal podglądu 2×, PNG 1200×630 i Web Share z fallbackiem |
| `js/tactical-ui.js` | Bezpieczna dekoracja SVG po montowaniu i aktualizacji tłumaczeń |
| `locales/*.json` | 14 kompletnych słowników |
| `sw.js`, `manifest.json`, `app-icon.svg` | Statyczny offline PWA i instalacja |
| `data.json` | Publiczna konfiguracja statyczna, bez sekretów |

## Audyty i automatyzacje

- `scripts/validate-game-math.js`: deterministyczne asercje mechanik.
- `scripts/i18n-sync.js`, `scripts/check-i18n-parity.js`: synchronizacja i kontrola słowników.
- `scripts/audit-ux-clarity.js`: opisy, CTA, i18n i przejrzystość ekranów.
- `scripts/visual-critic.js`: cztery viewporty, tokeny, kontrast i kolizje.
- `scripts/audit-seo-vitals.js`: kontrola metadanych i układu; brak sitemap z bezwzględnym URL jest błędem, a skrypt nie mierzy wyników Core Web Vitals.
- `scripts/audit-calculators-e2e.js`: uruchamia symulator 21 kart w istniejącym Playwright.
- `scripts/audit-performance-hygiene.js`: budżety i higiena ładowania.
- `tests/full-ux-audit.spec.js`: audyt przepływów, w tym pomoc, LTE i nowe akcje produktu.
- `tests/calculator-simulator.spec.js`: demo, pola zaawansowane i poprawne wyniki wszystkich 21 kart.
- `tests/helpers.js`: wspólne przygotowanie uwierzytelnionej lokalnej sesji testowej.
- `tests/smoke.spec.js`, `tests/player-journey.spec.js`, `tests/visual-audit.spec.js`, `tests/live-self-heal.spec.js`: pozostałe bramki E2E.
- `scripts/auto-dispatch-issues.js`, `scripts/auto-merge-copilot.js`: kontrolowane automatyzacje GitHub.
- `scripts/kingshot-intel.js`, `scripts/kingshot-intel-issue.js`: propozycje wiedzy w issue, bez autonomicznej implementacji.
- `scripts/update-codes.js`, `scripts/weekly-deep-clean.js`, `scripts/weekly-roadmap.js`: utrzymanie danych i raportów.
- `scripts/*.test.js`, `tests/kingshot-intel-issue.test.js`: testy istniejących skryptów Node.

Moduły produktu są ładowane przy publicznym starcie. Tryb DOA zmienia wyłącznie widoczność kart i szablonów sojuszu; dane diagnoz i scenariuszy pozostają w pamięci przeglądarki, poza cache PWA.
