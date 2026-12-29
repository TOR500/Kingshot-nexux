# Andrzej — podręcznik operacyjny

## Pamięć i role

Przed zadaniem przeczytaj `.github/copilot-instructions.md` oraz oba pliki `.github/memory/`. Dopisuj wyłącznie zweryfikowane wnioski bez sekretów lub danych osobowych. UX Surgeon, QA Sentinel, I18n Guardian i Perf Architect to opisane tam procedury przeglądu, a nie samodzielnie uruchamiane procesy.

## Kontrole lokalne

Po `npm ci` i instalacji Chromium dla Playwright uruchom:

```sh
node scripts/validate-game-math.js
node scripts/i18n-sync.js --check
node scripts/audit-ux-clarity.js
node scripts/visual-critic.js
npm run audit:perf
npx playwright test
```

Playwright uruchamia lokalny serwer HTTP zgodnie z `playwright.config.js`. Konfiguracja zawiera cztery projekty: `chromium`, `mobile-small`, `mobile` i `desktop`; dwa z nich używają tego samego rozmiaru desktopowego. `visual-critic.js` dodatkowo sprawdza rozmiary 375, 412, 768 i 1280 px. Sam fakt uruchomienia poleceń nie oznacza ich zaliczenia.

Audyt wydajności blokuje przekroczenia budżetów pojedynczych zasobów, CSS `@import` i synchroniczne XHR. Potencjalnie nieużywany kod, wywołania `console.error`, nazwy przycisków ikonowych i różnice wersji cache są wskazówkami do ręcznej weryfikacji, a nie dowodem błędu ani przyczyną niepowodzenia audytu.

## Automatyzacja

- **Check site:** push na `main` i PR; kontrole integralności, matematyki, tłumaczeń, wydajności i przeglądarki.
- **Guarded Copilot auto-merge:** reaguje m.in. na ukończenie Check site; wykonuje zaufany kod z gałęzi domyślnej i stosuje politykę autora, SHA, wyników kontroli i ochrony workflow. Ochrona gałęzi nadal obowiązuje.
- **Weekly deep clean:** niedziela 08:00 UTC lub ręcznie; audyty z zaufanej gałęzi, skonsolidowane zgłoszenie przy wykrytych problemach. Właściciel decyduje o przypisaniu.
- **Kingshot Autonomous Intel:** codziennie 06:00 UTC lub ręcznie; tworzy lub aktualizuje `auto-intel`. Sygnały społeczności i kody nie są automatycznie potwierdzonymi faktami. Człowiek sprawdza źródła i jawnie przypisuje pracę; workflow nie tworzy PR.

Przebiegi i szczegóły kontroli znajdują się w GitHub Actions. W zgłoszeniach nie umieszczaj surowych logów ani sekretów; podawaj bezpieczne podsumowanie i odnośnik do przebiegu. Harmonogramy nie gwarantują wykonania dokładnie o wskazanej godzinie ani ciągłej dostępności.
