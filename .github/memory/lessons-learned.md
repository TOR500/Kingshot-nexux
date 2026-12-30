# Wnioski z wdrożeń

- Wiedza doradcy musi wynikać z udokumentowanych mechanik; brak potwierdzonych danych nie uzasadnia wymyślania rekomendacji.
- Zmiana partialu wymaga sprawdzenia wersji `ASSET_VERSION` w `js/app.js` oraz wersji cache w `sw.js`.
- Podsumowanie profilu i eksport karty muszą zachować etykietę trybu demo; stan demo nie jest prawdziwym profilem.
- Dni 1–5 HoG mają udokumentowane tematy, ale dni 6–7 i harmonogram oszczędzania KvK/SvS zależą od aktywnej edycji; doradca nie może sugerować uniwersalnego planu wydatków.
- Prewalidacja OCR może ostrzegać o jakości przed uruchomieniem silnika, lecz rozpoznawanie nadal korzysta z istniejącego leniwego loadera Tesseract.
- Partial kalkulatora jest wstawiany asynchronicznie; wspólny `js/calc-engine.js` obserwuje dodany DOM i musi inicjalizować karty idempotentnie, zachowując `.res[id]` dla wyników i kopiowania.
- Wersjonowanie jest rozdzielone: `ASSET_VERSION` w `js/app.js` obejmuje locale/partiale/moduły, bezpośrednie zasoby mają query version w `index.html`, a Service Worker ma osobny `CACHE_NAME` w `sw.js`.
- Dialog Karty Dowódcy jest dołączony do `document.body`; reset profilu musi usuwać również jego Canvas i tekst dostępności.
- Rozdziel rozdzielczość eksportu Canvas od wymiarów podglądu CSS: mobilne skalowanie nie może obniżać jakości pobieranego PNG.
- Karta panoramiczna renderuje podgląd 2400×1260, ale eksport i udostępnianie wymagają próbkowania do PNG 1200×630.
- Scenariusz A/B musi łączyć wynik z polami, które rzeczywiście go wygenerowały; edycja bez ponownego obliczenia nie może zapisywać starego wyniku jako nowego wariantu.
- Historia kalkulatorów przechowuje do 10 wpisów z migawką wejść i surowymi wynikami liczbowymi; zapisuj dane bezpośrednio z obliczenia, nigdy nie odtwarzaj ich z lokalizowanego tekstu UI. Pomijaj nazwy, rostery i listy graczy, zachowuj znacznik demo, a wspólny kontekst AI udostępnia tylko zweryfikowane strukturalne wpisy.
- Statyczny sitemap wymaga rzeczywistego bezwzględnego adresu wdrożenia; względny adres aplikacji w przeglądarce nie rozwiązuje tego wymagania dla crawlera.
- Skrót wydarzenia do estymatora punktów musi wybrać odpowiedni tryb i wczytać stawki tego trybu; Alliance Mobilization nie używa automatycznie stawek KvK.
- Pole wklejanego kodu transferowego należy wykluczyć z ogólnego zbierania pól profilu; inaczej kod może zostać zapisany lub dołączony do kolejnego eksportu.
- Wykrywacz bottleneck może nazywać tylko jawny brak z walidowanego, nie-demo wyniku o znanym schemacie albo udokumentowanego odniesienia profilu; nie porównuj zasobów o różnych jednostkach ani nie nazywaj luki planu globalnym priorytetem konta.
- Briefing główny i Mini powinny korzystać z jednego generatora raportu. Kopia/PNG może zawierać tylko lokalizowane wnioski, jawne dane obliczenia bez identyfikatorów gracza i kanoniczny adres `SITE_CONFIG.productionUrl`.
- Rola taktyczna może zmieniać wskazówki, ale nie jest podstawą do wymyślania statystyk, kosztów ani gwarantowanej kontry. Formacje PvP i garnizonu są tylko udokumentowanymi punktami wyjścia.
