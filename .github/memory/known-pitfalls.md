# Znane pułapki

- Playwright nie kliknie elementu ukrytego w zwiniętym `<details>`: najpierw otwórz właściwy panel i sprawdź jego stan.
- Przy limicie czasu CodeQL sprawdź status i zakres analizy; limit nie jest potwierdzeniem braku błędów.
- CSP w `index.html` ogranicza źródła skryptów, workerów i połączeń OCR. Po zmianie Tesseract lub CDN sprawdź wszystkie odpowiednie dyrektywy, zamiast wyłączać CSP.
- Ścieżki precache w `sw.js` są względne względem katalogu aplikacji; testuj również wdrożenie w podkatalogu GitHub Pages i aktualizuj wersję cache przy zmianie zasobów.
- `workflow_run` z uprawnieniami zapisu nie może wykonywać kodu z PR; sprawdzaj bieżące SHA, pochodzenie PR i wymagane kontrole przed próbą scalenia.
