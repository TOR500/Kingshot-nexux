# Wnioski z wdrożeń

- Wiedza doradcy musi wynikać z udokumentowanych mechanik; brak potwierdzonych danych nie uzasadnia wymyślania rekomendacji.
- Zmiana partialu wymaga sprawdzenia wersji `ASSET_VERSION` w `js/app.js` oraz wersji cache w `sw.js`.
- Podsumowanie profilu i eksport karty muszą zachować etykietę trybu demo; stan demo nie jest prawdziwym profilem.
- Dni 1–5 HoG mają udokumentowane tematy, ale dni 6–7 i harmonogram oszczędzania KvK/SvS zależą od aktywnej edycji; doradca nie może sugerować uniwersalnego planu wydatków.
- Prewalidacja OCR może ostrzegać o jakości przed uruchomieniem silnika, lecz rozpoznawanie nadal korzysta z istniejącego leniwego loadera Tesseract.
- Partial kalkulatora jest wstawiany asynchronicznie; wspólny `js/calc-engine.js` obserwuje dodany DOM i musi inicjalizować karty idempotentnie, zachowując `.res[id]` dla wyników i kopiowania.
- Wersjonowanie jest rozdzielone: `ASSET_VERSION` w `js/app.js` obejmuje locale/partiale/moduły, bezpośrednie zasoby mają query version w `index.html`, a Service Worker ma osobny `CACHE_NAME` w `sw.js`.
- Dialog dołączony do `document.body` przeżywa usunięcie `#appScreen`; wylogowanie musi usuwać także jego Canvas i tekst dostępności, aby blokada sesji nie pozostawiała danych profilu na ekranie.
- Rozdziel rozdzielczość eksportu Canvas od wymiarów podglądu CSS: mobilne skalowanie nie może obniżać jakości pobieranego PNG.
- Scenariusz A/B musi łączyć wynik z polami, które rzeczywiście go wygenerowały; edycja bez ponownego obliczenia nie może zapisywać starego wyniku jako nowego wariantu.
- Statyczny sitemap wymaga rzeczywistego bezwzględnego adresu wdrożenia; względny adres aplikacji w przeglądarce nie rozwiązuje tego wymagania dla crawlera.
- Pole wklejanego kodu transferowego należy wykluczyć z ogólnego zbierania pól profilu; inaczej kod może zostać zapisany lub dołączony do kolejnego eksportu.
- Wymagane pola ukryte w zwiniętym panelu powinny być nazwane w jego podsumowaniu; walidacja i obliczenia muszą uwzględniać ich wartości również po zamknięciu panelu.
