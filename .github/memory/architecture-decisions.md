# Decyzje architektoniczne

- Aplikacja jest statyczna; nie dodajemy nowych kalkulatorów ani backendu.
- Prawo 3 Sekund: cel ekranu i następny krok muszą być jasne bez czytania ściany tekstu.
- Matematyka gry ma źródło w `docs/kingshot-mechanics.md`; nie zgadujemy statystyk, kosztów ani wyników.
- Styl AAA wykorzystuje ciemne tło `#090d16`, akcenty złota i cyjanu (m.in. `#f59e0b` i `#38bdf8`) oraz dostępny kontrast.
- **UX Surgeon** ocenia prostotę, układ Bento i cele dotykowe minimum 44 × 44 px.
- **QA Sentinel** kontroluje cztery konfiguracje Playwright, kontrast i błędy konsoli.
- **I18n Guardian** sprawdza parytet 14 języków i lokalizację tekstów.
- **Perf Architect** kontroluje zasoby, wolne LTE, ładowanie OCR i wersjonowany cache PWA bez danych użytkowników.
- Role to listy kontrolne; nie implikują uruchomienia osobnych agentów. Zmiany wymagają weryfikacji adekwatnej do ich zakresu.
- `auto-intel` pozostaje wyłącznie propozycją dla człowieka: bez automatycznego przypisywania, dispatchu czy PR.
