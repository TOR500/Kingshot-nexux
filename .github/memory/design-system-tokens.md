# Tokeny systemu wizualnego

Źródło wartości: `css/style.css`, blok `:root`. Nie duplikuj palety w nowych komponentach CSS.

| Zmienna | Wartość / zastosowanie |
| --- | --- |
| `--bg` | `#090d16`, płótno obsydianowe |
| `--bg-grad` | radialny gradient `#1a2942` do `#090d16` |
| `--card` | `rgba(18, 26, 43, 0.82)`, glass |
| `--card-2` | `rgba(24, 34, 53, 0.88)`, kontrolki |
| `--card-3` | `rgba(31, 45, 68, 0.94)`, aktywne powierzchnie |
| `--accent`, `--legendary` | `#f59e0b`, złoto |
| `--accent-hover` | `#fbbf24` |
| `--info` | `#38bdf8`, cyjan |
| `--mythic`, `--err` | `#ff4d4f` |
| `--epic`, `--purple` | `#a855f7` |
| `--rare` | `#3b82f6` |
| `--red-gear` | `#f43f5e` |
| `--text` | `#f8fafc` |
| `--muted` | `#94a3b8` |
| `--ok` | `#10b981` |
| `--border` | `rgba(255, 255, 255, 0.08)` |
| `--nav-icon` | Lokalna maska SVG zależna od `data-section`, fallback nawigacji przed dekoracją SVG |

## Powierzchnie i ruch

- Karty: padding minimum 16 px, rytm 12 px, blur 12 px z prefiksem Safari, obrys 1 px.
- Cień karty: `0 10px 30px rgba(0,0,0,.24)` i subtelna wewnętrzna krawędź cyjanowa; hover rozjaśnia krawędź, nie zmienia wymiarów.
- Przyciski: minimum 44 × 44 px; główna akcja złoto/cyjan, press `scale(.98)`.
- Liczby: `tabular-nums`; status oprócz koloru zawsze ma etykietę.
- `prefers-reduced-motion: reduce` wyłącza animacje i płynne przewijanie.

## SVG i iOS

- Ikony dekoracyjne: `viewBox="0 0 24 24"`, `fill="none"`, obrys `currentColor` lub lokalny gradient złoto/cyjan z unikalnym ID, zaokrąglone linie; `aria-hidden="true"`, bez fokusowania.
- Nie usuwaj tekstowej etykiety ani ikony pomocy `?`. Odświeżenie i18n musi ponownie dekorować nagłówki bez dublowania ikon.
- `viewport-fit=cover` w `index.html`; uwzględniaj wszystkie cztery `env(safe-area-inset-*)` w powłoce, nawigacji, doradcy i modalach.
- Dolny padding treści musi obejmować wysokość stałej nawigacji i inset Home. Modal mieści się w dostępnym ekranie i przewija wewnętrznie.
- Canvas Karty Dowódcy renderuje w skali 2×; podgląd skaluje się do szerokości ekranu, nie rozciąga strony.
