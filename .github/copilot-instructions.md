# Instrukcje dla Copilota

Stosuj poniższe zasady przy każdym zadaniu dotyczącym tego repozytorium.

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
