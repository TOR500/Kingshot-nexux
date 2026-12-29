# Playbook autonaprawy CSS, i18n, OCR i PWA

Przed zmianą zbierz diagnostykę, naprawiaj tylko przyczynę z bieżącej zmiany i ponownie uruchom właściwe kontrole. Po dwóch nieudanych próbach naprawy przerwij zamiast zapętlać testy; zapisz dokładny check, komunikat i kontekst.

## CSS / responsywność

1. Odtwórz problem w lokalnym serwerze HTTP i właściwym widoku; sprawdź overflow, clipping, focus, kontrast oraz rzeczywiste rozmiary celów dotykowych.
2. Dla reguł UI uruchom `node scripts/visual-critic.js` (audytuje 375×812, 412×915, 768×1024 i 1280×800), `node scripts/audit-ux-clarity.js` oraz Playwright.
3. Nie ukrywaj pól wymaganych bez zwiniętego `<details class="ux-advanced">`, nie obniżaj celów poniżej 44×44 px. Po zmianie CSS podbij query version stylesheetu w `index.html`; po zmianie zasobu odśwież też wersję cache w `sw.js`.

## i18n

1. Wszystkie teksty UI przechodzą przez `data-i18n*` albo `t()`/`tf()`; sprawdź także tekst generowany dynamicznie po zmianie języka.
2. Dla kompletnych tłumaczeń użyj `node scripts/i18n-sync.js --set-file <json>` z niepustym wpisem dla każdego z 14 języków (`en`, `pl`, `de`, `fr`, `es`, `pt`, `it`, `ru`, `tr`, `ar`, `id`, `ko`, `ja`, `zh`). Nie zostawiaj wartości `TODO_`.
3. Uruchom `node scripts/i18n-sync.js --check`; parity nie sprawdza jakości tłumaczeń, więc zweryfikuj też placeholdery i RTL w arabskim.

## OCR

1. OCR w `js/ocr.js` przechowuje kolejkę obrazów w pamięci i najpierw sprawdza jakość lokalnie; silnik Tesseract i jego dane językowe są ładowane dopiero po rozpoczęciu skanowania.
2. Przy błędzie odtwórz przepływ z lokalnym przykładowym obrazem, sprawdź stan kolejki/progress i brak `NaN`/błędów konsoli. Nie wysyłaj obrazów ani danych użytkownika do logów.
3. Przy zmianie CDN lub Tesseract sprawdź dyrektywy CSP w `index.html`; nie rozszerzaj źródeł ani cache poza konieczne zasoby.

## PWA / cache

1. `sw.js` cache'uje zasoby statyczne aplikacji same-origin; nigdy nie dodawaj profili, stanu gracza, obrazów OCR ani zewnętrznego silnika/danych OCR do precache.
2. Po zmianie JS/CSS/partial/locale podbij `ASSET_VERSION` w `js/app.js`, odpowiadające `?v=` w `index.html` dla bezpośrednio ładowanych zasobów i `CACHE_NAME` w `sw.js`.
3. Sprawdź instalację/aktualizację Service Workera, offline fallback i wdrożenie pod ścieżką GitHub Pages (względne ścieżki precache). Uruchom `npx playwright test` oraz kontrolę wydajności `node scripts/audit-performance-hygiene.js`.

## Źródła operacyjne

- Mechaniki: `docs/kingshot-mechanics.md` i `docs/kingshot-meta-encyclopedia.md`.
- Ładowanie locale/partiali i wersja assetów: `js/app.js` (`ASSET_VERSION`, `loadLocalePack`, `loadPartialInto`).
- Zakres cache PWA: `sw.js` (`CACHE_NAME`, `APP_ASSETS`, `fetch` handler).
- OCR leniwy i lokalny: `js/ocr.js`; odpowiednie źródła CSP: `index.html`.
