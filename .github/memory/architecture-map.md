# Mapa architektury

## Przepływ aplikacji

- `index.html` rejestruje Service Workera, ładuje `js/security.js`, `js/data.js` i `js/app.js`, a następnie udostępnia mount `#appScreen`.
- `js/app.js` ładuje `partials/app-screen.html` i partiale ekranów; w obrębie aplikacji cztery główne sekcje używają `.sec[data-tab]`, a nawigacja `.primary-nav .tab[data-section]`.
- Widok audytu to `#tab-audit`; analiza kończy się w `#auditDashboard`, a podsumowanie statusu i eksport są w `#battleStatusTitle`, `#profileNextStepText`, `#copyAllianceReport` i `#downloadCommanderCard`.
- Mini-Andrzej jest montowany z `partials/app-screen.html` w `#miniAndrzej`; `js/app.js` obsługuje routing tematów, plan Wargame i stan `aria-pressed`.
- `js/ocr.js` kolejkuje pliki wyłącznie w pamięci, lokalnie sprawdza ich jakość, a dopiero podczas rozpoznawania pobiera Tesseract i dane językowe z CDN.
- `js/calculators.js` zawiera audyt gracza i narzędzia eventowe; dla matematyki gry źródłem prawdy pozostaje `docs/kingshot-mechanics.md`, a ograniczenia wiedzy opisuje `docs/kingshot-meta-encyclopedia.md`.

## Istotne selektory DOM

- Start i auth: `#loginScreen`, `#appScreen`, `#passInput`, `#langSelect`.
- Profil i audyt: `#profileModeBadge`, `#profileWelcome`, `#manualProfileEditor`, `#auditDashboard`, `#auditFindings`, `#auditShareText`, `#profileNextStepText`.
- Doradca: `#advisorToggle`, `#miniAndrzej`, `#advisorTopics`, `#advisorResult`, `#wargameStage`, `#wargameProfile`, `#wargamePlan`.
- OCR: `#multiImgInput`, `#dropZone`, `#scanGallery`, `#ocrProgressWrap`, `#scanSummaryBox`.
- Event i ustawienia: `#ev-*`, `[data-calc-action]`, `#stateSaveBtn`, `#stateExportBtn`, `#stateImportBtn`, `#stateResetBtn`.
- Centrum R4/R5: `#leaderHub` w `partials/app-screen.html` to tylko skróty (`openLeaderTool(inputId)`) do istniejących narzędzi w `partials/tab-tactics.html`; nie duplikuj tam formularzy.

## Pamięć przeglądarki

- `doa_lang` — wybrany język; pakiety są pobierane przez `setLang()` i selektory `data-i18n*`.
- `doa_nexus_player_state_v2` — lokalny stan pól i preferencji profilu; nie dodawać go ani innych danych gracza do cache Service Workera.
- `doa_onboarding_complete_v1` — ukończenie onboardingu.
- `doa_player_profile_v7` — starszy klucz profilu, usuwany przy resecie.
- `doa_event_rates_{mode}` i `doa_event_mode` — stawki i tryb eventu.
- `sessionStorage` `doa_member_authenticated` oraz `doa_member_last_activity` — stan i bezczynność bieżącej sesji.

## Lokalizacja i cache

- `setLang()` w `js/app.js` ładuje `locales/{lang}.json`, aktualizuje `data-i18n`, placeholdery, tytuły i etykiety ARIA oraz odświeża wyniki.
- `scripts/i18n-sync.js --set-file <json>` synchronizuje jawnie dostarczone pełne tłumaczenia; `--check` sprawdza parytet.
- `ASSET_VERSION` w `js/app.js` wersjonuje żądania locale, partiali i modułów; analogiczne parametry głównych CSS/JS są w `index.html`.
- `sw.js` precachuje wyłącznie statyczne zasoby aplikacji same-origin pod wersjonowanym `CACHE_NAME`, usuwa stare cache i nie zapisuje danych użytkownika ani zewnętrznych runtime OCR.
