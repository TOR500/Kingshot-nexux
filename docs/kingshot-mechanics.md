# Kingshot Mechanics — źródło prawdy (DOA Nexus)

Ten dokument jest **jedynym źródłem prawdy** dla logiki kalkulatorów, symulatorów i walidatorów w projekcie DOA • Kingshot Nexus Pro.

Praktyczne wskazówki i ograniczenia udokumentowanej wiedzy opisuje [encyklopedia meta](kingshot-meta-encyclopedia.md). Nie zawiera ona zweryfikowanych kosztów TG5–TG8 ani uniwersalnej kolejności ulepszania Chief Gear i Charmów.

## 1) Walka — wzór referencyjny

```text
Kills = sqrt(Troops) * ((Attack * Lethality) / (EnemyDefense * EnemyHealth)) * SkillMod
```

### Znaczenie składników
- `sqrt(Troops)` — liczebność skaluje się pierwiastkowo: podwojenie wojsk nie daje 2× zabójstw, tylko ~1.41×.
- `Attack` i `EnemyDefense` — rdzeń „surowej” wymiany obrażeń.
- `Lethality` i `EnemyHealth` — mnożniki jakości obrażeń/wytrzymałości.
- `SkillMod` — łączny mnożnik aktywnych bonusów skilli/efektów ekspedycyjnych.

### Dlaczego Lethality/Health zwykle dają mocniejszy efekt relatywny
Przy wysokim bazowym `Attack` kolejne +X% `Attack` zwiększa już dużą bazę liniowo, podczas gdy `Lethality` i `EnemyHealth` działają w przeciwnych częściach ilorazu (`*` w liczniku i `/` w mianowniku), więc praktycznie przesuwają cały wynik bardziej „dźwigniowo” w końcowej relacji obrażeń.

### Dodatkowe mechaniki bojowe
- **Kawaleria** ma ~20% szansy na ominięcie Piechoty i bezpośredni atak na Łuczników.
- **Przepełnienie Szpitala:** przy braku miejsc niskie tiery zajmują sloty jako pierwsze, co zwiększa ryzyko trwałych strat wysokich tierów (T10/T11).

---

## 2) Rajdy i Joinerzy — „Zasada 4”

### Reguła wejścia skilli
- Liczy się wyłącznie **1. umiejętność ekspedycyjna bohatera na 1. slocie** (Kapitan z zieloną flagą) dla maks. 4 joinerów.
- W praktyce wybierani są joinerzy z najwyższym poziomem tego skilla.

### Stackowanie
- **Identyczne bonusy**: addytywnie.
  - Przykład: `4 × Chenko (+25% Lethality) => 1 + 4*0.25 = 2.00x`
- **Różne typy bonusów**: multiplikatywnie.
  - Przykład: `2 × Chenko (+25% Lethality) + 2 × Amane (+25% Attack) => 1.50 * 1.50 = 2.25x`
- **Petra (Evil Eye):** wiele klątw tego samego typu nie stackuje się wielokrotnie.

---

## 3) Formacje (Infantry / Cavalry / Archers)

## Presety referencyjne
- **Bear Hunt:** `10% / 10% / 80%`
- **Bear Hunt (optymalizowany):** `2–10% / 10–21% / 77–80%`
- **PvP / Rajdy / Swordland Showdown / Alliance Championship:** `50% / 20% / 30%`
  - warianty ofensywne: `45% / 25% / 30%` lub `40% / 30% / 30%`
- **Obrona / Garnizon:** `60% / 20% / 20%`
  - wariant: `70% / 30% / 0%`

### Próg minimalny typu wojsk
Skrajne rozkłady (np. `0/0/100`) schodzące poniżej praktycznego minimum jednego typu powodują realny spadek efektywności (~20% obrażeń w praktyce walki).

---

## 4) Batch Healing (leczenie paczkami)

```text
InstantHealSeconds = AllyAssists * AllyHelpTimeSeconds
```

### Ambasada — punkty kotwiczące
| Poziom Ambasady | Maks. pomocy | Czas 1 pomocy | Natychmiastowe leczenie |
|---|---:|---:|---:|
| 1  | 10 | 8s  | 80s |
| 10 | 15 | 37s | 555s |
| 20 | 20 | 67s | 1340s |
| 30 | 30 | 97s | 2910s |

### Badania sojuszu
- **Cooperative Protocols I:** do `+150s` czasu pomocy.
- **Treaties I:** do `+5` oraz `+15` limitu pomocy (węzły badawcze).

---

## 5) War Academy (T11) i eventy (HoG / KvK Prep)

### Koszty T11 (referencyjne)
- **1 typ wojsk:** `13,421` Truegold Dust, `3,974,000` Gold, `10,324` Truegold
- **3 typy wojsk:** `40,263` Dust, `11,922,000` Gold, `30,972` Truegold
- **Pełne drzewko + dodatkowe węzły:** `82,122` Dust, `24,120,000` Gold, `63,171` Truegold

### Hall of Governors — harmonogram punktacji (Dni 1–7)
1. Dzień 1 — City/Build
2. Dzień 2 — Heroes/Research
3. Dzień 3 — Beast/Pets
4. Dzień 4 — Troop Training
5. Dzień 5 — Power Surge / Gear Finale
6. Dzień 6 — etap wydarzenia serwerowego (wg aktywnej edycji)
7. Dzień 7 — etap wydarzenia serwerowego (wg aktywnej edycji)

**Twarda zasada punktowa:** natychmiastowe kończenie za gemy **nie daje** punktów za `Speedups`.

---

## 6) Dane obecne w repo (`js/data.js`) do obowiązkowego uwzględniania

- Presety formacji używane w UI:
  - Bear `10/10/80`, Bear high-archer `5/5/90`, PvP `50/20/30`, Defense `60/20/20`, Crazy Joe `80/20/0`.
- Opisy KvK/HoG w i18n zawierają gotowe stawki dla dni 1–5 (m.in. 30 pkt/min speedupów dla dnia treningu, punkty za Truegold/Tempered TG, Mythic Shards, Essence, Mithril, Widgets).
- War Academy w danych UI:
  - 30 technologii, grupy: Infantry/Cavalry/Archers.
  - zakres poziomów `0–30`.
  - obecny model kosztów w aplikacji ma charakter estymacyjny i powinien być nadpisywany twardymi kosztami z sekcji 5 przy kalkulatorach T11.

---

## 7) Reguła implementacyjna dla kalkulatorów

Każdy nowy lub modyfikowany kalkulator/symulator **musi**:
- liczyć wg wzorów i zasad z tego dokumentu,
- walidować wejście (zero `NaN`, `undefined`, `Infinity`, wartości ujemnych po błędnym wejściu),
- pokazywać wynik w strukturze: **Masz / Potrzebujesz / Brakuje**,
- podawać graczowi wskazanie „skąd wziąć dane w grze” przy każdym polu wejściowym.
