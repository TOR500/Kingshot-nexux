# Wnioski z wdrożeń

- Wiedza doradcy musi wynikać z udokumentowanych mechanik; brak potwierdzonych danych nie uzasadnia wymyślania rekomendacji.
- Zmiana partialu wymaga sprawdzenia wersji `ASSET_VERSION` w `js/app.js` oraz wersji cache w `sw.js`.
- Podsumowanie profilu i eksport karty muszą zachować etykietę trybu demo; stan demo nie jest prawdziwym profilem.
- Dni 1–5 HoG mają udokumentowane tematy, ale dni 6–7 i harmonogram oszczędzania KvK/SvS zależą od aktywnej edycji; doradca nie może sugerować uniwersalnego planu wydatków.
- Prewalidacja OCR może ostrzegać o jakości przed uruchomieniem silnika, lecz rozpoznawanie nadal korzysta z istniejącego leniwego loadera Tesseract.
- `ASSET_VERSION` w `js/app.js`, parametry `?v=` w `index.html` i `CACHE_NAME` w `sw.js` są ustawiane ręcznie i mogą się rozjechać; przy zmianie zasobów wyrównaj je do tej samej, nowej wartości.
