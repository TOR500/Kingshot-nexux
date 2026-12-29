# Encyklopedia Kingshot — wskazówki do DOA Nexus

Ta encyklopedia streszcza [mechaniki używane w aplikacji](kingshot-mechanics.md). Formacje i koszty są punktami odniesienia, nie gwarancją wyniku; porównuj je z aktualnym opisem w grze i zasadami swojego sojuszu.

## Bear Trap, rajdy i garnizon

- Referencyjny skład wojsk Bear to 10% piechoty, 10% kawalerii i 80% łuczników. Ustal skład zgodnie z poziomem wojsk i zaleceniami prowadzącego rajd.
- Dla PvP i rajdów repozytorium podaje formację 50/20/30, a dla obrony 60/20/20. To presety odniesienia, nie gwarancja zwycięstwa; sprawdź też własne statystyki, cele i zasady dowódcy.
- Gdy dołączasz do rajdu, sprawdź pierwszą umiejętność ekspedycyjną kapitana w pierwszym slocie. Według dokumentu mechanik uwzględnianych jest maksymalnie czterech joinerów; sprawdź również poziom ich umiejętności.
- W udokumentowanym przykładzie cztery identyczne bonusy +25% Lethality sumują się do mnożnika 2,00; dwa bonusy +25% Lethality i dwa +25% Attack dają 2,25. Petra (Evil Eye) nie nakłada wielokrotnie klątw tego samego typu. To przykłady z modelu, a nie uniwersalne zestawy bohaterów.
- Dobór bohaterów zależy od ich dostępności, poziomów umiejętności i roli w rajdzie. Repozytorium nie potwierdza aktualnej, uniwersalnej listy najlepszych składów.

## PvP, KvK i SvS

- Formacja 50/20/30 (piechota/kawaleria/łucznicy) jest referencyjnym punktem wyjścia dla PvP, a 60/20/20 dla obrony. SvS nie ma w projekcie osobnego, zweryfikowanego presetu.
- Porównuj rzeczywiste statystyki i wymagania wydarzenia, zamiast traktować preset jako osobistą rekomendację. Wydawanie przyspieszeń i materiałów planuj pod aktualne zasady punktacji wydarzenia.
- Natychmiastowe zakończenie za klejnoty nie jest punktowane jako użycie przyspieszeń według dokumentu mechanik.

## Truegold TG1–TG8 i War Academy

- Konfiguracja kalkulatora zapisuje koszt kolejnych poziomów Town Center jako: TG1 `660 TG`, TG2 `790`, TG3 `1 190`, TG4 `1 400`, TG5 `1 675`, TG6 `1 850 TG + 45 TTG`, TG7 `2 100 TG + 75 TTG`, TG8 `2 450 TG + 120 TTG`. Są to założenia obecnego modelu aplikacji; sprawdź je względem swojego królestwa i bieżącego ekranu gry.
- Kalkulator skaluje te koszty osobno zaokrąglając każdy poziom: Town Center ×`1`, zestaw „core” (TC, Ambasada i trzy koszary) ×`2,45`, a pełny zestaw (plus Command Center) ×`2,85`. Nie są to osobne tabele kosztów dla każdego budynku. Koszt Truegold Dust w kalkulatorze T11 wynosi `13 421` na typ wojsk; dokładne koszty T11 są opisane w [mechanikach](kingshot-mechanics.md).
- Wpisz posiadane TG, Tempered TG i Dust oraz wybierz zakres i cel. Kalkulator pokazuje koszt, braki, osiągalny poziom, a punkty KvK wylicza ze stawek `2 000` za TG i `30 000` za TTG. Czas i przyrost mocy są pokazywane tylko wtedy, gdy wpiszesz własne wartości na poziom.
- Dzień 1 HoG w repozytorium dotyczy miasta/budowy; dzień 2 bohaterów/badań; dzień 3 bestii; dzień 4 szkolenia wojsk; dzień 5 przypada na Power Surge / finał ekwipunku. Dni 6–7 zależą od aktywnej edycji wydarzenia. To podział tematów, nie zweryfikowany harmonogram wydawania konkretnych zasobów.

## Chief Gear i Charmy

- Optymalizator Governor Gear porównuje rzeczywiste rangi sześciu slotów i zapasy Satin, Gilded Threads oraz Artisan Vision. Dla kolejnego kroku liczy `punkty KvK / (suma kosztów tych trzech materiałów)` i pokazuje do trzech slotów z najwyższym stosunkiem; przy remisie zachowuje kolejność slotów. Wynik to ranking modelu punktów i kosztów aplikacji, nie porównanie bojowych statystyk.
- Optymalizator 18 Charmów wymaga poziomu każdego slotu i zapasów Guides, Designs i Secrets. Kolejkę tworzy zachłannie: na każdym kroku wybiera slot z najniższym `poziom × waga` (piechota `1,00`, łucznicy `0,98`, kawaleria `1,22`), a ulepsza go tylko wtedy, gdy wystarczą wszystkie wymagane materiały. Wagi są regułą kolejki narzędzia, nie potwierdzoną przewagą bojową.
- Przed wydaniem materiałów sprawdź w grze koszt i wpływ wybranego kroku. Nie traktuj punktowego rankingu Gear ani ważonej kolejki Charmów jako uniwersalnej meta-priorytetyzacji.

## Leczenie partiami

- Odzyskiwany czas jednej partii zależy od liczby pomocy i czasu pojedynczej pomocy: `liczba pomocy × czas pomocy`.
- Pomocnik leczenia w aplikacji szacuje partię jako `floor(pomoce × 97 × (1 + szybkość leczenia / 100) / 3,2)`, ograniczoną do liczby rannych. Zakłada 97 sekund na pomoc i 3,2 sekundy na leczenie żołnierza; to założenia estymatora, a nie dokładny przelicznik serwera. Osobny model mechaniki zapisuje odzyskany czas jako `liczba pomocy × czas jednej pomocy`.
- Wysyłaj kolejne partie odpowiednie do faktycznego limitu pomocy sojuszu; unikaj stałej liczby rannych jako uniwersalnej recepty.

## Przygotowanie do KvK / SvS

- Repozytorium opisuje dni HoG 1–5, ale nie ustala 7-dniowego planu oszczędzania ani uniwersalnych faz przygotowań KvK/SvS. Dni 6–7 są zależne od wydarzenia.
- Użyj trackera dni i estymatora punktów w aplikacji: wpisz plan i stawki z aktywnego wydarzenia, a przed wydaniem sprawdź aktualne zasady. Domyślne stawki w trybie KvK są danymi konfiguracji kalkulatora, nie obietnicą stałej punktacji w każdej edycji.
- Natychmiastowe zakończenie za klejnoty nie daje punktów za użycie przyspieszeń według dokumentu mechanik.
