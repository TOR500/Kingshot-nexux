# Checklista jakości światowej klasy

- [ ] Prawo 3 sekund: cel i następny krok widoczne na początku ekranu; główna akcja jasna, bez martwych pustych obszarów.
- [ ] Mobile-first: brak poziomego przewijania i kolizji warstw na 375×812, 412×915, 768×1024 i 1280×800.
- [ ] Cele dotykowe mają co najmniej 44×44 px; nagłówki zachowują wspólną typografię, a paleta używa spójnych tokenów CSS.
- [ ] Wyniki i dane liczbowe używają `tabular-nums`; sprawdź kontrast. `visual-critic.js` automatycznie weryfikuje WCAG AA; poziom AAA wymaga osobnego sprawdzenia tam, gdzie jest wymagany.
- [ ] Każdy nowy tekst ma prawidłowy klucz i tłumaczenie w 14 plikach `locales/*.json`; zalicz `node scripts/i18n-sync.js --check`.
- [ ] Przykładowe dane są jawnie oznaczone jako demo w ekranie i raportach; nie przedstawiaj ich jako danych gracza.
- [ ] Mechaniki i eventy są opisane zgodnie z `docs/kingshot-mechanics.md` i `docs/kingshot-meta-encyclopedia.md`; wnioski modelu oznacz jako założenia lub wskazówki taktyczne.
- [ ] PWA ma zwiększoną wersję cache po zmianie zasobów, cache'uje tylko statyczne pliki same-origin i nie przechowuje profili graczy ani Tesseract.
- [ ] OCR jest ładowany leniwie, obrazy otrzymują lokalną kontrolę jakości, a błędne wejście daje zrozumiałą wskazówkę.
- [ ] Uruchom walidator mechanik, kontrolę i18n, audyt UX, audyt wizualny, testy wydajności i pełne Playwright; sprawdź konsolę i offline.
- [ ] Nie zmieniaj `.github/workflows/` w ramach poprawy produktu bez odrębnego uzasadnienia i zgody.
