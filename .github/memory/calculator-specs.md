# Rejestr kalkulatorów

Zakres obejmuje 21 istniejących kalkulatorów w czterech partialach. `index.html` jest powłoką; formularze montuje `js/app.js`. Główny wynik każdego narzędzia ma stabilny identyfikator `.res`; wspólny UX w `js/calc-engine.js` używa go do przykładów, ujawniania pól, następnego kroku i kopiowania. Nie zmieniaj wzorów bez aktualizacji `docs/kingshot-mechanics.md` oraz deterministycznych testów.

Historia w `js/calc-library.js` zapisuje jedynie tekst wyniku, czas, identyfikator i status demo; nie przywraca formularza. Przykładowe presety gracza są wyraźnie oznaczone jako niezweryfikowane i nie zastępują referencyjnych formacji w mechanikach.

Wartości opisane w dokumentach jako „model” albo „estymata” nie są gwarancją mechaniki serwera. Dla kosztów/stats bez potwierdzenia stosuj etykietę estymaty i każ sprawdzić dane w grze.

| Kalkulator | Wynik i istotne selektory DOM | Model / źródło prawdy |
|---|---|---|
| Punkty wydarzenia | `#kvkOut`; `#kMode`, `#kSpeed`, `#kTg`, `#kTtg`, `#kRate*` | Suma ilości × edytowalna stawka. Stawki domyślne to założenia modelu, można je nadpisać: mechaniki §8. |
| Truegold | `#tgOut`; `#tgCur`, `#tgTar`, `#tgScope`, `#tgOwned`, `#ttgOwned`, `#tgDustOwned` | Suma kosztów TG1–TG8 z mnożnikiem zakresu, koszt zaokrąglany poziomami; dane i mnożniki są założeniami modelu: mechaniki §8. T11 Dust: `13 421` na typ wojsk, mechaniki §5/§8. |
| Advanced Truegold | `#advancedTgOut`; `#atgCurrent`, `#atgTarget`, `#atgOwned`, `#atgBaseCost`, `#atgGrowth` | Estymata sumy `round(base × growth^(level−1))`; parametry są wpisywane przez gracza, nie potwierdzają tabeli kosztów gry. |
| War Academy | `#academyOut`; `#academyDefaultFrom`, `#academyDefaultTo`, `#academyTechRows` | Koszty są estymacyjne; 30 technologii i zakres 0–30 opisują mechaniki §6. Dla kosztów T11 używaj wyłącznie kotwic z §5. |
| Plecak przyspieszeń | `#bagOut`; `#sp1m`, `#sp5m`, `#sp1h`, `#sp3h`, `#sp8h`, `#sp24h` | Suma liczby przedmiotów × minuty na przedmiot; wynik punktów używa aktywnej stawki. Punktacja i zasady eventów: mechaniki §5/§8. |
| Fragmenty bohaterów | `#shardOut`; `#shCur`, `#shTar`, `#shOwned` | Suma kosztów kolejnych progów i odjęcie zapasu; koszty progów pochodzą z konfiguracji aplikacji, nie są tabelą zweryfikowaną przez mechaniki. |
| Punkty Pets | `#petOut`; `#petFood`, `#petMarks`, `#petMedals` | Punkty liczy lokalny model eventu z ilości i stawek; nie traktuj konfiguracji jako uniwersalnej punktacji eventu. Mechaniki §5/§8. |
| VIP | `#vipOut`; `#vipCur`, `#vipTar`, `#vipOwned` | Różnica progów VIP minus posiadane punkty; progi i przelicznik są konfiguracją aplikacji, nie tabelą z mechanik. |
| Top 3 Hero Gear | `#top3Out`; `#budHam`, `#budMit`, `#heroOptGoal`, `#inf*`, `#arc*`, `#cav*` | Heurystyka priorytetu wyposażenia/mastery, nie wynik bojowy ani potwierdzone meta. Mechanics §8 zastrzega ograniczenia modeli Gear. |
| Exclusive Weapon / Widgets | `#widgetOut`; `#widCur`, `#widTar`, `#widOwned` | Koszt poziomów i braki według konfiguracji aplikacji; porównaj z grą. |
| Governor Charms | `#govOut`; `#ch_inf_1…6`, `#ch_arc_1…6`, `#ch_cav_1…6`, `#cGuides`, `#cDesigns`, `#cSecrets` | Kolejka sortuje poziom × waga; dodaje krok tylko przy wystarczających materiałach. Wagi i ograniczenia: mechaniki §8. |
| Governor Gear | `#ggOut`; `#ggCur`, `#ggTar`, `#ggPieces`, `#ggSatin`, `#ggThreads`, `#ggVision`, `#chiefGearSlot1…6` | Model ROI: `(punktacja kosztu × 36) / suma kosztów materiałów`; nie mierzy statystyk bojowych. Mechaniki §8. |
| Szkolenie / promocja wojsk | `#troopOut`; `#trMode`, `#trFromTier`, `#trTier`, `#trCount`, `#trSpeed`, `#trBuff` | Czas/koszty używają konfiguracji tierów aplikacji; dla T11 sprawdzaj referencyjne koszty z mechanik §5. |
| Leczenie / triage | `#healOut`; `#wTotal`, `#wBatch`, `#hSpeed`, `#hHelps`, `#healAutoWindow`, `#kvkDead`, `#triageGems` | Odzyskany czas: liczba pomocy × czas pomocy. Estymator liczby leczonych wojsk i jego ograniczenia: mechaniki §4/§8 oraz encyklopedia §32–36. |
| Budowa / badania | `#buildOut`; `#bH`, `#sB`, `#bHelps`, `#aS` | Czas pozostały wynika z lokalnego modelu prędkości, pomocy i przyspieszeń; zweryfikuj wejściowe bonusy w grze. |
| Ochrona magazynu | `#stOut`; `#stCap`, `#stBw`, `#stSi` | Porównanie wprowadzonych zapasów z wprowadzonym limitem; limit jest danymi gracza, nie domyślną tabelą potwierdzoną przez mechaniki. |
| Bear Trap / rajd | `#bearOut`; `#bearGen`, `#bearRole`, `#bearCustomLeader`, `#bearCustomJoiners` | Limit czterech joinerów i stackowanie skilli: mechaniki §2; formacja Bear 10/10/80: §3/§6. Dobór składu pozostaje zależny od dostępnych bohaterów. |
| Porównywarka bohaterów | `#heroCompareOut`; `#heroAName`, `#heroAClass`, `#heroAAttack`, `#heroALethality`, `#heroADamage` oraz odpowiedniki `B` | Porównuje wpisane bonusy; dokument referencyjny walki to wzór z mechanik §1. Nie uzupełnia ani nie potwierdza wartości umiejętności. |
| Symulator bitwy | `#simOut`; `#simAttCnt`, `#simAttTier`, `#simAttStat`, `#simAttForm`, `#simDefCnt`, `#simDefTier`, `#simDefStat`, `#simDefForm` | Obowiązuje referencyjny wzór Kills z mechanik §1 i presety formacji §3/§6. Wynik symulacji nie jest gwarancją serwera ani uniwersalnym prawdopodobieństwem wygranej. |
| Synchronizacja rajdu | `#raidSyncOut`; `#raidImpact`, `#raidPlayers` | Czas wymarszu = czas uderzenia UTC − czas marszu wpisany dla danego gracza; czysta arytmetyka czasu. |
| Skład marszu | `#marchOut`; `#mCap`, `#mMode`, `#mQueues`, `#custInf`, `#custCav`, `#custArc` | Dzieli pojemność według wpisanych udziałów. Presety Bear/PvP/obrony w mechanik §3/§6 są odniesieniem, nie gwarancją optymalnego wyniku. |

Entry pointy logiki są w `js/calc-configs.js`, `js/calculators.js` i `js/battle.js`; identyfikatory wyników/formularzy są w `partials/tab-events.html`, `tab-optimizer.html`, `tab-troops.html` i `tab-tactics.html`. Wspólne wyniki muszą zachować `.res[id]`, żeby działały stan demo i przycisk kopiowania.
