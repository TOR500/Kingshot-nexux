# Instrukcje dla Copilota

Stosuj poniższe zasady przy każdym zadaniu dotyczącym tego repozytorium.

## Mapa architektury

- `index.html` — jedyny dokument UI; zawiera layout ekranu logowania, zakładki kalkulatorów, nawigację mobilną i podpięcia wszystkich skryptów/styli.
- `css/style.css` — komplet stylów (mobile-first, responsywność, układ kart/zakładek, kolory, spacing, klasy pomocnicze `hidden`, `danger`, badge itp.).
- `js/data.js` — źródło danych domenowych i lokalizacji: `DEFAULT_CONFIG`, pełny `LANG_PACK` (14 języków), statyczne tabele/presety wykorzystywane przez kalkulatory.
- `js/ocr.js` — pipeline OCR (kolejka obrazów, preprocess canvas, ładowanie Tesseract z fallbackami CDN, ekstrakcja danych ze screenshotów).
- `js/calculators.js` — logika kalkulatorów ekonomii/rozwoju konta (punkty, leczenie, budowa, VIP, truegold, war academy, magazyn itd.).
- `js/battle.js` — logika kalkulatorów bojowych i taktycznych (symulacje starć, rally, porównania, narzędzia PvP/KvK).
- `js/app.js` — bootstrap aplikacji i orkiestracja UI (logowanie SHA-256, i18n `setLang`, przełączanie zakładek, profil, panel admina, zapis/odczyt danych).
- `docs/kingshot-mechanics.md` — obowiązkowa dokumentacja referencyjna i jedyne źródło prawdy dla matematyki gry oraz mechanik kalkulatorów/symulatorów.
- `.github/workflows/check-site.yml` — workflow CI uruchamiany na `push`/`pull_request`; szybkie kontrole integralności + automatyczne testy Playwright smoke.

## Projekt

- To „DOA • Kingshot Nexus Pro” — statyczna aplikacja webowa hostowana na GitHub Pages.
- Używaj czystego HTML, CSS i JavaScript. Nie dodawaj backendu ani zależności wymagających backendu.

## UX kalkulatorów

- Każdy kalkulator projektuj tak, aby był zrozumiały dla zwykłego gracza.
- Przy każdym polu wejściowym dodaj krótki opis, podpowiedź, tooltip lub placeholder wyjaśniający, co wpisać i gdzie znaleźć tę wartość w Kingshot.
- Wyniki przedstawiaj czytelnie, prostym językiem i z wyraźnym wyróżnieniem podsumowania.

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

7. **100% Wielojęzyczności:** Każdy nowy tekst, przycisk, komunikat błędu czy opis musi być od razu dodany do systemu tłumaczeń i przetłumaczony na wszystkie 14 języków w `js/data.js`. Zabronione jest wpisywanie tekstów na sztywno po polsku lub angielsku w HTML/JS.

8. **Wersjonowanie zasobów:** Przy każdej zmianie w plikach CSS lub JS podbijaj parametr wersji (`?v=...`) w `index.html`, aby przeglądarki na telefonach zawsze pobierały najnowszą wersję zamiast starej z pamięci podręcznej.

9. **Brama PR — testy obowiązkowe:** Przed otwarciem KAŻDEGO Pull Requesta agent MUSI:
   - uruchomić lokalny serwer HTTP dla repozytorium,
   - uruchomić testy Playwright (`npx playwright test`),
   - potwierdzić brak regresji w widoku mobilnym `390x844` i desktopowym `1280x800`.
  PR bez przejścia tego zestawu testów jest niedopuszczalny.
