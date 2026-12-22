# Zero

Arkusz obliczeniowy w stylu Mathcada: strona A4, pola matematyczne edytowane WYSIWYG, zmienne, jednostki, macierze,
liczby zespolone, funkcje użytkownika i wbudowane. Interfejs w całości po polsku. Aplikacja webowa (Vite + React + TypeScript +
Tailwind 4) pakowana do Tauri v2; ta sama baza kodu działa w przeglądarce.

Ten plik jest **zbiorem wiedzy o programie** dla programisty i dla AI dodającego kolejne narzędzia. Czytaj go w całości przed zmianami;
szczegółowe listy kontrolne są w [docs/ZASADY-ELEMENTOW.md](docs/ZASADY-ELEMENTOW.md) (nowy element wzoru) i w rozdziale
„Jak dodać…” poniżej. Lista funkcji wbudowanych (generowana): [docs/FUNKCJE.md](docs/FUNKCJE.md).

## Spis treści
1. [Uruchomienie i polecenia](#1-uruchomienie-i-polecenia)
2. [Konwencje](#2-konwencje)
3. [Mapa kodu](#3-mapa-kodu)
4. [Model danych i plik .zws](#4-model-danych-i-plik-zws)
5. [Geometria: strony, marginesy, siatka](#5-geometria-strony-marginesy-siatka)
6. [Silnik obliczeń](#6-silnik-obliczeń)
7. [Edytor wzorów](#7-edytor-wzorów)
8. [Rysowanie i mysz](#8-rysowanie-i-mysz)
9. [Pasek narzędzi, ustawienia, formatowanie](#9-pasek-narzędzi-ustawienia-formatowanie)
10. [Obsługa programu (opis dla użytkownika)](#10-obsługa-programu-opis-dla-użytkownika)
11. [Jak dodać…](#11-jak-dodać)
12. [Testy](#12-testy)
13. [Pułapki i wskazówki](#13-pułapki-i-wskazówki)
14. [Ograniczenia i pomysły](#14-ograniczenia-i-pomysły)
15. [Tauri](#15-tauri)

---

## 1. Uruchomienie i polecenia

```
npm install
npm run dev               # przeglądarka, http://localhost:3000/Zero/
npm run lint              # tsc --noEmit  (to jest „kompilator” – uruchom po każdej zmianie)
npm run build             # vite build → dist/
npm test                  # testy logiki (tests/logic.ts), wymaga Node ≥ 22.7
npm run docs:functions    # odtwarza docs/FUNKCJE.md z rejestru funkcji wbudowanych
```

Testy i narzędzia w `tools/` uruchamiane są przez `node --experimental-transform-types` (bez dodatkowych zależności).
Testy w przeglądarce (Playwright) nie są w repozytorium – patrz [Testy](#12-testy).

## 2. Konwencje

- Interfejs, komunikaty błędów i komentarze w kodzie są **po polsku**. Separator dziesiętny w wynikach i przy wpisywaniu to kropka,
  przecinek rozdziela argumenty funkcji. Minus w wynikach to „−” (U+2212, `polishNum`).
- Każda zmiana powinna przejść `npm run lint` i `npm run build` bez błędów; nowe zachowanie dostaje test w `tests/logic.ts`.
- Bez nowych zależności bez wyraźnej potrzeby. Kolory UI przez zmienne motywu (`--h-RRGGBB`, patrz `Theme.ts`), nie na sztywno.
- Atrybuty `data-testid` na elementach interfejsu (testy Playwright się do nich odwołują): `sheet-page`, `tool-<klawisz>`,
  `opt-notation`, `opt-zeros`, `opt-scope`, `menu-…`.
- Stan arkusza zmienia się **wyłącznie** przez `Worksheet.commit(etykieta, mutacja)` – to daje cofanie/ponawianie i znacznik „niezapisane”.
- Pola nie mają stałych identyfikatorów w pliku poza `id` regionu; węzły wzoru mają `id` nadawane przez `newId()` (służą do
  podświetlania błędów i rodzajów nazw w DOM).

## 3. Mapa kodu

| Plik | Rola |
|---|---|
| `src/core/Worksheet.ts` | model arkusza (`SheetData`, `Region`, `MathNode`), geometria stron, `sanitize` (odczyt pliku), klasa `Worksheet` (historia, serializacja) |
| `src/core/MathEval.ts` | lekser → parser → AST → obliczanie; jednostki, macierze, liczby zespolone, funkcje użytkownika, formatowanie wyników (`formatValue`, `formatNumber`), `evalSheet` |
| `src/core/Builtins.ts` | rejestr funkcji wbudowanych (`BUILTINS`), stałe (`CONSTANTS`), kategorie; algebra macierzy (eigen, rref…) |
| `src/core/Complex.ts` | arytmetyka i funkcje elementarne liczb zespolonych (`C = [re, im]`) |
| `src/core/MathEdit.ts` | edytor WYSIWYG: kursor (`Caret`), zaznaczenie, wstawianie struktur, kasowanie, tryb edycji symbolu (`op`), macierze |
| `src/components/MathView.tsx`, `src/math.css` | rysowanie wzorów i wyników; atrybuty `data-*` używane przez mysz |
| `src/components/SheetView.tsx` | strona, plusik, pola, mysz (`hitTest`, `findOp`), klawiatura, schowek, przenoszenie, ramka zaznaczenia, wiele stron |
| `src/components/ToolOptionsBar.tsx` | pasek: przycisk „Operatory”, zapis liczb, końcowe zera, dokładność, czcionka |
| `src/components/OperatorsMenu.tsx` | menu „Operatory” (`OPERATOR_GROUPS`) i „Programming” (`PROGRAMMING_GROUPS`): ten sam panel z kategoriami |
| `src/components/StatusBar.tsx` | pozycja kursora (mm), widok strony/szkicu, zoom |
| `src/components/menus.ts`, `MenuBar.tsx` | budowa menu (Plik, Edycja, Dokument, Widok, Pomoc) |
| `src/components/FunctionsDialog.tsx`, `MarginsDialog.tsx`, `SheetPropsDialog.tsx`, `SettingsDialog.tsx`, `AboutDialog.tsx` | okna dialogowe (powłoka: `DialogWindow.tsx`, stos okien: `core/dialogStack.ts`) |
| `src/App.tsx` | zakładki dokumentów, otwieranie/zapis/zamykanie, skróty, stan paska opcji (zakres: pole / zaznaczone / dokument) |
| `src/core/Keys.ts`, `Settings.ts`, `Persist.ts`, `Recent.ts`, `Theme.ts` | skróty klawiszowe, ustawienia programu, trwały zapis (localStorage / plik Tauri), ostatnie pliki, motywy |
| `src/core/PrintSheet.ts` | `sheetToHtml`: HTML wszystkich stron do druku (zawsze układ strony); pola bierze `SheetView.printHtml()`, wysyła `platform.printHtml` |
| `src/platform/` | przeglądarka kontra Tauri: pliki, okno, druk, stan okna |
| `tests/`, `tools/`, `docs/` | testy logiki, generator dokumentacji funkcji, dokumentacja |

## 4. Model danych i plik .zws

```
SheetData { format:'zero-worksheet', version, page{width,height}, margins{top,right,bottom,left} (mm), gridMm (5|2.5),
            options{ precision, fontSize, notation, zeros }, regions: Region[] }
Region    { id, kind:'math'|'text', x, y (px, wielokrotność siatki), body: MathNode[], text, result: boolean,
            unit: MathNode[]|null,                       // jednostka wyniku wpisana przez użytkownika
            fontSize|precision|notation|zeros: … | null } // null = ustawienie dokumentu
MathNode  = ch{c} | struct{t: frac|sqrt|paren|sup|sub|idx|det, s: MathNode[][]} | mat{r,c,s: MathNode[][]}
          | prog{s: MathNode[][], lv: number[]}           // program: linie i ich poziomy (0..12); słowa kluczowe to ch{c:'if'…}
```

- Wzór to **ciąg węzłów** (`body`). `ch` to pojedynczy znak (cyfra, litera, `+ - * :=`, `ᵀ`, `!`, `,`, `..`, złamania `↲+ ↲- ↲* ↲/`, porównania `< > ≤ ≥ == ≠`, logiczne `∧ ∨ ¬`; `==` to gruby znak „równe”, stałe `EQ`, `NOT`, `isCmp`, `isLogic` w `Worksheet.ts`);
  struktury mają własne ciągi potomne `s` (frac: licznik, mianownik; sqrt: stopień, podpierwiastkowa; macierz: komórki wierszami).
  `sup` dotyczy węzła stojącego przed nim; `sub` to indeks dolny nazwy (`a_1`); `idx` to indeks macierzowy `[ ]`.
- Format pliku to JSON (rozszerzenie `.zws`). **Każde nowe pole modelu** wymaga: wartości domyślnej w `defaultData`/`Region`, normalizacji
  w `sanitize` (odczyt nie ufa plikowi) i decyzji, co robią starsze pliki bez tego pola (np. `notation` brak → `'decimal'`, żeby stare
  arkusze wyglądały jak dotąd; marginesy brak → 0 i pozycje przeliczone na siatkę 5 mm). Zmianę niezgodną wstecz oznacz podniesieniem `VERSION`.
- `Worksheet.commit(label, mutate, coalesce?)` – jedyna droga zmiany danych; zwraca `false`, gdy nic się nie zmieniło. Serializacja:
  `serialize()` / `Worksheet.parse()`.
- Puste miejsca □ (`PH`) są **wyliczane przy rysowaniu**, nie zapisywane w wzorze.

## 5. Geometria: strony, marginesy, siatka

- `geometry(d, view, plusY?, minPages?)` zwraca `Geo` (mapowanie współrzędnych dokumentu na ekran i z powrotem, liczba stron, `pitch`
  strony, obszar pisania). Wszystko, co zależy od stron, liczy się tutaj – nie w komponentach.
- Liczba stron **wynika z położenia pól i plusika** (nic nie jest zapisywane): Enter na dole ostatniej strony dokłada stronę, pusta
  ostatnia znika, gdy plusik z niej wyjdzie. Puste strony między zajętymi zostają.
- Marginesy (mm) – presety 25 / 12,5 / 50 / 30,48 albo własne (`MarginsDialog`); obszar pisania ≥ 50 mm. Siatka 5 mm (zwykła) lub 2,5 mm
  (gęsta) biegnie od lewego i górnego marginesu; dolny margines jest dopasowywany do pełnej liczby oczek. Wiersz (Enter, Backspace, Delete) = 5 mm.
- **Widok strony** (domyślny): kartki z marginesami. **Widok szkicu**: ciągła płachta z dodatkowym obszarem 19 cm „na marginesie”
  (pola tam liczą się normalnie, ale w widoku strony i w druku ich nie widać). Druk zawsze używa układu strony (`SheetView.printHtml`, `sheetToHtml`).
- Pole przecinające dolną krawędź obszaru pisania jest ucinane (`clip-path`), a dalsza część rysowana jako nieklikalna kopia od górnego
  marginesu następnej strony (`splitAcrossPages` w `SheetView`; dokładana jest strona przez `needPages`). Pole w edycji jest pokazywane w całości.
- Kolejność obliczeń: **od góry do dołu, w wierszu od lewej do prawej** (`evalSheet` sortuje po `y`, potem `x`).

## 6. Silnik obliczeń

### 6.1 Potok
`MathNode[]` → `lex()` (tokeny + lista odwołań do nazw `seen: IdRef[]`) → `Parser` → `Ast` → `evalAst()` → `Value`
→ `formatValue()` → `ResultView` (to, co rysuje `MathView`). `evalSheet(data)` przelicza wszystkie pola po kolei na wspólnym środowisku
`Env = Map<string, Value>` i zwraca dla każdego pola `RegionEval { kinds, res }`: `kinds` mówi, czym jest każda nazwa (`'var' | 'unit' |
'undef' | 'fn' | 'im'`) – od tego zależą kolory/kroje w `MathView`; `res` to wynik lub błąd.

### 6.2 Wartości
- `Val { v, d: Dim, p, im?, nest? }` – liczba w **jednostkach SI** (m, kg, s), wymiar `Dim = [L, M, T]`, `p` = „preferowana jednostka
  wyświetlania” (nazwa → wykładnik; stąd `2 m·100 cm` ma sens), `im` = część urojona, `nest` = macierz zagnieżdżona jako element.
- `Mat { m:true, r, c, v: Val[] }` (wierszami). `Value = Val | Mat`. Pomocnicze: `sc` (wymaga **rzeczywistej** liczby), `scx` (dopuszcza
  zespoloną), `scalar`, `mkMat`, `isMat`, `checkNum`, `fromC`, `cOf`.
- Jednostki: tabela `UNITS` w `MathEval.ts` (jedna linijka na jednostkę). Nazwa bez definicji, będąca jednostką, jest jednostką (granatowa);
  zmienna o tej nazwie ma pierwszeństwo; w trakcie edycji pola nowe nazwy są zmiennymi, a rozstrzygnięcie następuje po zatwierdzeniu.
  Zero bez jednostki pasuje do dowolnej jednostki (`0 + 5 m`). Wynik dostaje jednostkę automatycznie (`autoUnit`/`DERIVED`: N, Pa, J, W)
  albo tę wpisaną przez użytkownika w `Region.unit` (`fitUnit` – niezgodny wymiar uzupełnia z przodu: `2 m·100 cm`).
- Stałe: `π, pi, e, deg` (`CONSTANTS`); `ORIGIN` (domyślnie 0) – początek numeracji macierzy.

### 6.3 Liczby zespolone
- `2i`, `1j`: `i`/`j` zaraz po liczbie (bez przerwy) to jednostka urojona – token `num` z `im`; kind `'im'`, rysowane prostym krojem. `2*i` oraz samo
  `i` to zwykła nazwa (zmienna). Arytmetyka: `Complex.ts` + `scalarBin`, `powerV`, `gaussC` (wyznacznik i odwrotność przez eliminację
  Gaussa–Jordana na zespolonych, osobliwość względem największego elementu).
- Wyświetlanie `a + bi`, z jednostką `(a + bi) m` (`NumView.im`, `numGlyphs` w `MathView`); składowe poniżej 1e-12 względnie są zerowane.
- Wartości główne: `sqrt(−4)=2i`, `ln(−1)=πi`, `asin(2)=π/2−1.317i` (jak Mathcad). Funkcje wbudowane dostają wersję rzeczywistą i zespoloną
  (`f1(name, cat, doc, fReal, fComplex)` w `Builtins.ts`): wynik rzeczywisty, gdy jest skończony, inaczej zespolony. Funkcje porządkujące i
  numeryczne (`max`, `sort`, `mod`, `floor`, `rank`, `root`…) są tylko rzeczywiste – używają `sc`/`realOnly` i zgłaszają to komunikatem.
- Wynik, który nie jest liczbą (`ln(0)`, nieskończoność), pozostaje błędem „Wynik nie jest liczbą”.

### 6.4 Formy przypisania (`evalRegion`)
`x := …`; `A[i,j] := …` i `v[i] := …` (tworzy/powiększa macierz zerami; ciągi użyte w indeksach lewej strony są zmiennymi pętli – wzór
liczony dla wszystkich kombinacji, wyniki trafiają od razu do macierzy, więc można agregować sumy); `f(x, y) := …` (funkcja użytkownika:
parametry lokalne, wartości zmiennych brane z chwili definicji, głębokość rekurencji ≤ 200); `[a b; c d] := wyrażenie` (zestaw zmiennych –
wymiary muszą się zgadzać, nazwy różne); ciągi `a, b .. c` i zakresy `a .. c` (definicja macierzy przez ciągi: `M[i,j] := i + j`).
Tylko jedno `:=` w polu. Błąd niesie `ids` węzłów do podświetlenia na czerwono: `throw new MathError(komunikat, ids)`.

### 6.5 Funkcje wbudowane
Rejestr `BUILTINS` w `Builtins.ts`: `def(nazwa, kategoria, sygnatura, opis, min, max, (args, ctx) => Value)` oraz `defLazy` (argumenty jako AST,
np. `root`). `evalCall` rozstrzyga kolejność: **funkcja użytkownika → zmienna → wbudowana → mnożenie nazwy przez nawias**. Nazwy funkcji to
kind `'fn'` (prosty krój). Rejestr zasila okno **Pomoc › Funkcje wbudowane…** i `docs/FUNKCJE.md`. Dodatkowe zasady:
`!` (silnia) to operator postfiksowy w parserze, nie funkcja; `gcd/lcm` przyjmują ≥ 1 argument; `eigenvals/eigenvecs` – patrz niżej.
- **Wartości własne**: macierz rzeczywista symetryczna → Jacobi (wartości malejąco); inne (także zespolone) → iteracja QR z przesunięciem
  Wilkinsona + odwrotna iteracja dla wektorów. Wektory mają długość 1; dla wartości rzeczywistych pierwsza niezerowa składowa jest
  dodatnia, dla zespolonych największa co do modułu składowa jest rzeczywista i dodatnia (konwencje Mathcada). Wektor własny jest
  określony z dokładnością do stałej – różnice w znaku/fazie względem innego programu nie oznaczają błędu.
- `root(f(x), x)` (z wartością początkową `x := …`; Newton, potem skan przedziału), `root(f(x), x, a, b)` (Brent), `root(z, n)` – pierwiastek n-tego stopnia.
- `polyroots` zwraca wszystkie pierwiastki (także zespolone); `lsolve` korzysta z `invert` (działa na zespolonych).

### 6.6 Formatowanie wyników
- `evalSheet` ustawia modułową zmienną `FMT = { notation, zeros }` (z pola albo z dokumentu), którą czyta `formatNumber(x, prec)` – dzięki temu
  podpis funkcji formatującej się nie zmienia. Zapisy: `general` (dziesiętny dla 0,001 ≤ |x| ≤ 1000, inaczej naukowy; stałe `GEN_LO/GEN_HI`),
  `decimal`, `scientific`, `engineering` (wykładnik ÷ 3), `percent` (×100 i `%`; zespolone → dziesiętny). Zaokrąglanie „po ludzku”
  (`rnd`: 1,2345 → 1,235). `zeros` zostawia końcowe zera.
- `ResultView`: `num?: NumView {mant, exp?, im?, noRe?, paren?}`, `mat?: ResMat` (komórki z `num`), `unitNodes` (edytowalna jednostka),
  `error`. Rysuje je `MathView` (`numGlyphs`); kursor w wyniku porusza się po znakach (`data-rcell`, `data-rp`).

## 7. Edytor wzorów

`MathEdit.ts` jest czystą logiką (bez DOM): operuje na `Ed { body, result, caret }`.
- **Caret**: `path` (ścieżka `[indeksWęzła, indeksCiągu, …]`), `i` (pozycja w ciągu), `anchor` (zaznaczenie), `res` (kursor za `=`, w wyniku),
  `op` + `side` (tryb edycji symbolu), `cells` (zaznaczenie komórek macierzy). `fixCaret` naprawia kursor po zmianie ciała.
- **Symbol działania** (tryb `op`): strzałki zatrzymują się „na” symbolu – znaki `+ − · := ᵀ !`, kreska ułamka, daszek potęgi, znak i kreska
  pierwiastka, nawiasy, kreski wyznacznika, nawiasy macierzy i indeksu, złamania wiersza. Symbol pulsuje biało-niebiesko (`mopedit`). Klawisz
  **zamienia** symbol na inny (`convertOp`, tablice `OP_TARGET`/`PAREN_TARGET`; operandy zostają, puste miejsca zostają puste), Backspace/Delete
  go usuwa (`deleteOp`). Predykaty: `isOp`, `isPostOp`, `isEditOp`, `opFirst`, `isPost`. **Ten sam stan można ustawić kliknięciem** (rozdział 8).
- **Wejście**: `typeKey(ed, klawisz)` – jedna funkcja przyjmuje znak albo klawisz specjalny (`KEY_MATRIX`, `KEY_ROW`, `KEY_COL`, `KEY_TR`,
  `KEY_BRK[...]`); `moveLeft/Right/Vertical/Home/End`, `extend` (spacja rozszerza zaznaczenie: operand → działania w lewo → struktura → całość),
  `backspace`, `del`, `growSelection`, `selectionBetween`, schowek: `selectionNodes`, `insertNodes`, `nodesToText`, `cloneNodes`.
- Reguły, które trzeba zachować: `/`, `^`, `\` biorą operand z lewej (licznik, podstawa, stopień) i z prawej (mianownik, wykładnik,
  podpierwiastkowa); działanie bez operandu pokazuje □; indeks `[ ]` jest częścią czynnika (`K[i]` + `/` → ułamek z całym `K[i]`);
  `(`/`)`/`|` obejmują wyrażenie z danej strony kursora; `:` w indeksie lub liście argumentów wychodzi z nawiasu i wstawia `:=`;
  Backspace tuż za `)` oraz Delete tuż przed `(` zdejmują nawias od razu (tylko macierz najpierw się zaznacza); błędy pokazują się po zatwierdzeniu pola.
- Macierze: `Ctrl+M` wstawia 1×1, `Shift+Enter` wiersz, `Shift+Spacja` kolumnę (limit `MAT_MAX`=40); zaznaczanie komórek Shift+strzałki lub myszą;
  Delete usuwa wiersze/kolumny/macierz/czyści komórki zależnie od zaznaczenia.
- Wpisanie `!` wstawia silnię (`FACT`), `Ctrl+Shift+T` transpozycję (`TR`), `|` wyznacznik/moduł, `[` indeks, `,` przecinek lub ciąg, `..` zakres,
  `_` indeks dolny nazwy, `"` pole tekstowe.

## 8. Rysowanie i mysz

`MathView.tsx` rysuje `MathNode[]` w DOM; **kontrakt z myszą to atrybuty `data-*`** (kto je zmieni, psuje klikanie):

| Atrybut | Znaczenie |
|---|---|
| `data-rid` | pole (region) |
| `data-seq="r.0.1…"` / `"u…"` | ciąg węzłów (`r` = wzór, `u` = jednostka wyniku) i jego ścieżka |
| `data-ni` / `data-slot` | węzeł o danym indeksie / puste miejsce w ciągu |
| `data-opidx` (+ `data-opside`, `data-opzone`) | **symbol działania** do kliknięcia: indeks węzła; strona nawiasu 0/1; strefa `top` (kreska pierwiastka) lub `edges` (boki macierzy) |
| `data-res`, `data-rcell`, `data-rp` | wynik, jego komórka, znak w komórce |
| `data-unit` | jednostka wyniku |

- `SheetView.hitTest(x, y, regionId)` zamienia punkt ekranu na pozycję w ciągu (`HitPos`). **Najpierw** `findOp` (symbole działania z powiększonym
  obszarem trafienia, wygrywa najmniejszy), potem wynik/jednostka, potem najbliższy węzeł (połowa szerokości decyduje, po której stronie).
  Złamane wzory (`.mline`) liczą w obrębie wiersza; `ownKids(root, selektor, seq)` wybiera tylko elementy należące do danego ciągu.
- Element, który ma być klikalny, **nie może mieć `display: none`** (używaj `visibility: hidden` – patrz daszek `.mhat` poza edycją).
- Klasy: `.mc` znak; `.k-var/.k-unit/.k-undef/.k-fn/.k-im` rodzaje nazw; `.msel` zaznaczenie; `.mopedit*` pulsowanie symbolu; `.merr-obj` błąd (czerwony).
- `SheetView` trzyma stan edycji (`edit {id, target:'body'|'unit', caret, rc?}`), `plus` (pozycja plusika), `selected` (zaznaczone pola),
  historię przez `Worksheet`; `onEditChange`/`onSelectChange` informują `App` (zakres paska formatu).

## 9. Pasek narzędzi, ustawienia, formatowanie

- **Czcionka wzorów:** Latin Modern Math (`src/fonts/LatinModernMath.otf`, licencja GUST Font License, ładowana przez `src/fonts.css`; do wydruku `PrintSheet` dokleja ten sam `@font-face` z bezwzględnymi adresami). Nazwy funkcji wbudowanych i jednostki są prostym pismem; litery zmiennych (`.mc.ml`) używają `LatinModernMath-Italic.otf` – to ta sama czcionka z kursywą matematyczną (Unicode 1D434…) przypisaną zwykłym literom, więc tekst w DOM i w schowku się nie zmienia; plik powstaje skryptem `python3 tools/gen-math-italic-font.py` (fonttools). Nawiasy `( )` to zaokrąglona ramka CSS (`border` + `border-radius`, rozciąga się na wysokość zawartości): wąskie, otwierający z minimalnym odstępem z lewej, zamykający z prawej, bez odstępu przed nawiasem po nazwie funkcji (poza 0,05 em na nawis kursywy f).


- `ToolOptionsBar`: jeden przycisk **Operatory** (`OperatorsMenu`) wysuwa panel z kategoriami jak w Mathcad Prime: Algebra, Złamanie wiersza, Rachunek
  różniczkowy, Porównania, Definicje i obliczenia, Inżynieria, Wektory i macierze. Pozycja z `keys` wstawia klawisze (`onInsert(klawisz)` → `SheetView.typeKey`);
  pozycja bez `keys` to działanie jeszcze nieobsługiwane (wyszarzona, bez akcji: `÷` w linii, `%`, `∫`, `d/dx`, `Σ`, `Π`, `∈`, `⊕`, `×`, `‖x‖` itd.).
  Nowy przycisk dopisz w `OPERATOR_GROUPS` (`data-testid` = `tool-<pierwszy klawisz>` albo `id`). Poza menu: lista zapisu liczb, przełącznik końcowych zer, miejsca dziesiętne, czcionka, ↺.
- **Zakres** ustawień formatu (`App.changeOptions`): edytowane pole, a gdy go nie ma – **zaznaczone pola** (ramka, Ctrl+A, Shift+klik), a gdy
  nie ma żadnych – ustawienia dokumentu (`SheetData.options`). Pole przechowuje własne wartości (`fontSize/precision/notation/zeros`, `null` = jak w
  dokumencie); ↺ zeruje je do `null`. Nowa opcja formatu = pole w `SheetOptions` **i** w `Region` + `sanitize` + `changeOptions` + `ToolOptionsBar`.
- Ustawienia programu (motyw, kolor akcentu, skróty) – `Settings.ts` + `SettingsDialog`; skróty z menu – `Keys.ts` (`FIXED_SHORTCUTS` są stałe).

## 10. Obsługa programu (opis dla użytkownika)

- **Ekran dotykowy** (`pointer: coarse`): przy edycji wzoru (albo po dotknięciu pustego miejsca) fokus dostaje ukryte pole `kbd-proxy` w `SheetView`, więc otwiera się klawiatura ekranowa. Jego zdarzenia `input`/`beforeinput` są zamieniane na zwykłe zdarzenia `keydown` (Backspace, Delete, znaki), więc cała obsługa klawiatury wzorów działa bez zmian. Pola tekstowe mają własne `textarea`. Test: `tests/e2e/mobile.spec.mjs`.
- Przycisk **ƒx** (`tool-math`) obok `Aa` zakłada puste pole matematyczne z jednym miejscem na wpisanie (`newMath` → `createMath`) w miejscu plusika.

### Pola i plusik
- Klik na arkuszu = plusik (siatka). Pisanie zakłada pole matematyczne, `"` – tekstowe. Enter zatwierdza pole i stawia plusik pod nim, Tab – z prawej;
  strzałki przesuwają plusik; po wyjściu z pola strzałką plusik staje z odpowiedniej strony; plusik wchodzący w pole włącza jego edycję.
  Backspace w pustym polu je usuwa. Enter na plusiku wstawia pusty wiersz (pola pod nim schodzą), Backspace/Delete cofa to.
- Pola stoją dołem liter (linią bazową) na linii siatki. Podczas edycji reszta arkusza nie jest przeliczana – dopiero po wyjściu z pola.
- Złap pole za krawędź, by je przenieść; ramką zaznaczasz wiele pól; Delete usuwa, strzałki przesuwają zaznaczone pola.
- **Schowek**: Ctrl+C/X/V na zaznaczonych polach kopiują całe pola (układ zachowany; także do schowka systemowego jako tekst); wklejenie trafia
  w plusik, a bez niego – pod wszystkie pola; zwykły tekst z zewnątrz tworzy pole tekstowe. We wzorze – kopiowanie fragmentu ze strukturą.
- Ctrl+Z/Ctrl+Y: każda zmiana wzoru to osobny krok. Ctrl+kółko – powiększanie względem kursora.

### Wzory
- `:` wstawia `:=`, `=` pokazuje wynik (kursor staje na końcu jednostki wyniku, jeśli jest). `/` ułamek, `^` potęga (`^` po potędze bierze czynnik w nawias),
  `\` pierwiastek (stopień: strzałka ← z początku liczby podpierwiastkowej), `(` nawias, wyjście ze struktury strzałką →.
- Spacja rozszerza zaznaczenie. Wpisany znak nie kasuje zaznaczenia – kursor idzie za nie (wieloskładnikowe jest ujmowane w nawias).
- Nawiasy: kursor z lewej strony operandu – `(` obejmuje, `)` stawia nawias z pustym miejscem; z prawej odwrotnie. Wewnątrz nawiasu `)` go zamyka.
  `|` – wyznacznik (macierz) lub wartość bezwzględna (liczba); na aktywnym nawiasie `|` zamienia go na kreski, `(`/`)` z powrotem.
- Indeks dolny nazwy: `_` (`a_1` to osobna zmienna; znak spoza liter/cyfr kończy indeks). Litery nazw są kursywą, cyfry prostym tekstem.
- Ciągi i indeksy: `a, b .. c` wektor; `a .. c` liczby całkowite; `A[i,j]`, `v[0..2]` (numeracja od `ORIGIN`); macierz zagnieżdżona jako element.
  Działania na macierzach: `+ −` (te same wymiary), `·`, `/` przez liczbę, `^-1`, `^n`, `ᵀ`, `|A|`. Zagnieżdżone macierze: `+ − · /` element po elemencie.
- **Funkcje użytkownika** `f(x, y) := …`; nazwa przed nawiasem to wywołanie, jeśli funkcja istnieje, inaczej mnożenie (`a(2+1)`; `2(3)` to zawsze mnożenie).
- **Programowanie** (przycisk Programming): węzeł `prog {s, lv}` – linie (`s`) i poziomy (`lv`, pierwsza linia zawsze 0). Słowa kluczowe (`if elseif alsoif else while for break continue return try onerror`), `←` i `∈` to zwykłe węzły `ch` (słowo kluczowe stoi na początku linii) i **operatory** edytora: zaznaczane (tryb op, pulsują), zamieniane klawiszem na inne słowo kluczowe, kasowane. Lewa kreska programu to też operator (Backspace usuwa cały program). Linia otwierająca blok (`if`, `while`, `for`, `try`, `on error`…) dostaje pustą linię o poziom głębiej; `for` dostaje `∈`, `try` dodaje `on error`. Enter w programie dodaje linię (`KEY_LINE`), `]` – program / linię (`KEY_PROG`), `{` – `←`, `}` – `if`. Skróty Ctrl+… patrz `relKey` w `SheetView` i `docs/FUNKCJE.md`. Program zaczyna się od **jednej** linii (`]`); Enter dodaje linię pod bieżącą, a na początku niepustej linii – **przed** nią. Z lewej każdy blok ma podwójną kreskę z wcięciem (`.mprb`, klikalna: zaznacza blok `Caret.blk`, pulsuje biało-niebiesko; sekwencja strzałek →: kursor przed kreską → kreska zaznaczona → wnętrze bloku (też z zaznaczonego `else`); ← idzie w drugą stronę; Backspace/Delete na zaznaczonej kresce czyści blok do jednej pustej linii). Z prawej szare kreski (`.mprgb`, zawsze widoczne): pierwsza obejmuje cały program (od 2 linii), następne – instrukcje zajmujące ≥2 linie (`progBars`: if z else if/also if/else, while, for, try z on error), nigdy niebieskie. Za kreskami są **szczeliny** (`.mprs`) – pozycje kursora (`Caret.lvl` = numer kreski, kursor zajmuje całą wysokość instrukcji): klik albo → z **ostatniej** linii instrukcji (z pozostałych → następna linia), ← wraca. Enter lub wpisanie czegokolwiek w szczelinie tworzy linię na poziomie instrukcji tuż za nią (pusta linia tylko zmienia poziom – `setLevel`). Wysoki kursor stoi też przed instrukcją wielolinijkową (początek linii `if/for/while/…`). Nie ma szarego zaznaczenia obszaru; zaznaczone linie to jeden jasnoniebieski prostokąt (od najpłytszego poziomu zaznaczenia do szarych kresek), a zakres rozszerza się poziomami: zaznaczenie sięgające poza blok instrukcji obejmuje też tę instrukcję (`progLineSpan`), else/else if zawsze z całą instrukcją. Prostokąt sięga tuż za szarą kreskę najbardziej zewnętrznej zaznaczonej instrukcji, a przeciąganie można zacząć też w szczelinie między szarymi kreskami. Wklejony program (linie) wchodzi do programu, w którym stoi kursor, bez dodatkowego poziomu: pusta linia jest zastępowana, w innym razie linie dochodzą pod bieżącą (`insertNodes`); poza programem powstaje nowy program. Przeciąganie można zacząć od symbolu działania (zaznaczenie zaczyna się przed nim lub za nim). Kopiowanie linii zachowuje układ (wklejany jest mniejszy program); prawdziwe zaznaczenie to jasnoniebieskie podświetlenie linii przeciągnięte myszą (`Caret.lines`, `lineSelectionBetween`): Delete/Backspace usuwa je razem z blokami, kopiowanie daje mniejszy program, wpisanie znaku je zastępuje. Wysoki kursor przed instrukcją jest jedną linią pionową przy lewej kresce instrukcji. Dolna linia instrukcji jest z nią związana: nie da się jej usunąć ani wyprowadzić z bloku, a usunięcie instrukcji usuwa też blok (`removeOpener`); `∈` jest częścią `for`; `else`, `break`, `continue`, `try`, `on error` nie mają miejsca z prawej strony (kursor za nimi zamienia się w zaznaczenie słowa, → z zaznaczonego `else` wchodzi do jego wnętrza). Silnik: `parseProg`/`runProg` w `MathEval.ts` (zmienne lokalne w kopii środowiska, limit 1 000 000 kroków, `for` po macierzy kolumnami).
- **Porównania i logika** (menu Operatory › Porównania): `<` `>`; `≤` `≥` powstają przez `=` zaraz po `<` / `>` (także na zaznaczonym znaku); gruby `=` (logiczne „równe”) to `Ctrl+=`
  (tylko w edytowanym wzorze; poza nim `Ctrl+=` nadal powiększa), `≠` `Ctrl+3` (w przeglądarce Chrome zajmuje je przełączanie kart, w Tauri działa), `∧` `Ctrl+Shift+7`, `∨` `Ctrl+Shift+2`,
  `¬` `Ctrl+Shift+1`. Prawda to 1, fałsz 0: `1<2=` daje 1. Niezerowa wartość jest prawdą. Priorytet od najsłabszego: `∨`, `∧`, `¬`, porównania, `+ −`, reszta;
  łańcuch `a<b<c` to `(a<b)∧(b<c)`. Macierze element po elemencie, jednostki muszą być zgodne, równość z tolerancją 1e-12, zespolone tylko `=`/`≠`.
  Szczegóły w `docs/FUNKCJE.md`. Znaki te mają najniższy priorytet, więc wpisane po zaznaczeniu same nie dają nawiasu (`prec`/`needsParen` w `MathEdit.ts`).
- **Złamanie wiersza** (Equation Break): przyciski `+↲ −↲ ·↲ ÷↲`; na końcu wiersza ↲, następny wiersz zaczyna się znakiem działania (przy `:=` – pod
  treścią za nim); wynik stoi przy pierwszym wierszu. Węzeł złamania to `ch` z `c ∈ {'↲+','↲-','↲*','↲/'}` (`isBrk`, `brkOp`).
- **Wyniki**: wynik macierzowy ze wspólną jednostką ma ją raz za macierzą (edytowalną); przy różnych jednostkach każdy element ma własną. Kursor
  w wyniku chodzi po znakach i komórkach, można zaznaczać i kopiować (Ctrl+C – komórki rozdzielone tabulatorem); wyniku nie da się edytować,
  Backspace w wyniku usuwa `=`. Delete tuż przed `=` kasuje wynik; pusta jednostka + Backspace usuwa wynik i wraca na koniec wzoru.
- **Liczby zespolone**: `2i`, `1j` (patrz 6.3). **Silnia**: `n!`. **Zestawy zmiennych**: `[b c d] := [1 2 3]`.
- **Symbole działania** zaznaczasz strzałkami albo kliknięciem w sam symbol; zaznaczony zamieniasz klawiszem (`+` i `/` → ułamek, `| |` i `(` → nawias) lub usuwasz.

### Zapis liczb
Lista na pasku: Ogólny (0,001…1000 dziesiętnie, poza tym naukowo), Dziesiętny, Naukowy, Inżynierski, Procentowy; przełącznik „końcowe zera”
(1.500 zamiast 1.5); „miejsca dziesiętne” liczone w mantysie przy zapisie naukowym/inżynierskim. Nowe dokumenty mają zapis ogólny, stare pliki – dziesiętny.

### Dokument i widok
Menu **Dokument**: marginesy, siatka (5 / 2,5 mm), widok strony/szkicu (także w pasku statusu). Menu **Pomoc**: funkcje wbudowane, o programie.
Pozycja kursora w pasku statusu jest w mm.

## 11. Jak dodać…

**Nową funkcję wbudowaną** – w `Builtins.ts`: `def('nazwa', CAT.xxx, 'nazwa(x)', 'opis po polsku', min, max, (a) => …)`. Zasady: argumenty to `Value`
(liczba lub macierz); użyj `mapV` dla działania element po elemencie, `dimlessC`/`dimless` dla argumentów bez jednostki, `sc` gdy ma być
rzeczywista (zespolona da czytelny błąd), `fromC` dla wyniku zespolonego; zachowaj jednostki tam, gdzie to ma sens; błędy jako
`MathError` po polsku. Potem: `npm run docs:functions`, test w `tests/logic.ts`. Okno pomocy uzupełnia się samo.

**Nową jednostkę** – jedna linijka w `UNITS` (`f` = mnożnik do SI, `d` = wymiar); nowy wymiar pochodny z nazwą – dopisz do `DERIVED`.

**Nowy element wzoru / operator / strukturę** – wykonaj całą listę z [docs/ZASADY-ELEMENTOW.md](docs/ZASADY-ELEMENTOW.md): model + `sanitize`, parser i
**wszystkie** przechodniki po AST (`freeNames`, `collectRootVars`, `usesName`), rysowanie z `data-ni`/`data-opidx`, klawiatura (`typeKey`,
predykaty, `convertOp`, `deleteOp`), mysz (`findOp`), schowek/tekst (`nodesToText`), README, test logiki i test w przeglądarce.

**Nową opcję formatu wyniku** – patrz rozdział 9 (pole w `SheetOptions` i `Region`, `sanitize`, `changeOptions`, pasek) oraz `formatNumber`/`FMT`.

**Nową pozycję menu / okno** – `menus.ts` (`MenuEntry` z `testId`), okno w `components/` na bazie `DialogWindow` + `useFormDialogKeys(id, onCancel, submit)`
(kolejność argumentów ma znaczenie), rejestracja w `App.tsx`.

**Nowy typ regionu** (np. wykres) – rozszerz `Region.kind`, `sanitize`, rysowanie i obsługę w `SheetView`, a obliczenia w `evalSheet`; model i
historia zostają w `Worksheet.ts`, interfejs nie powinien znać logiki obliczeń.

## 12. Testy

- `npm test` (Node ≥ 22.7, bez przeglądarki) uruchamia `tests/all.ts`: `logic.ts` (zespolone, `!`, gcd/lcm, eigen, przypisanie do macierzy, formaty liczb),
  `core.ts` (jednostki, zmienne, macierze, indeksy, zakresy, funkcje użytkownika, `Worksheet`: zapis/odczyt/cofanie/`sanitize`, geometria, klawisze `MathEdit`),
  `builtins.ts` (przypadek dla **każdej** funkcji z `BUILTINS` i stałej oraz kontrola pokrycia – test pada, gdy zarejestrowana funkcja nie ma przypadku)
  `operators.ts` (porównania, logika, priorytety, jednostki, macierze, edytor, zapis pliku)
  i `fixtures.ts` (prawdziwy plik `tests/fixtures/mes.zws`: kratownica MES, wyznacznik 9.079, przemieszczenia, siły, naprężenia, reakcje).
  Pomocnicy w `tests/helpers.ts`: wzory buduje się **tak jak z klawiatury** – `typed('(1+2i)(1-2i)=')` wywołuje `ME.typeKey` na każdym znaku
  (pamiętaj: `x^2-2` wstawia `-2` do wykładnika; wyjście ze struktury to strzałka →, oznaczana `>` – gdy potrzebny jest znak „większe”, użyj `typedKeys([...])`; dedykowane budowanie węzłami: `call`, `mat`, `paren`).
  `run([ciała pól], {notation, zeros, precision})` zwraca tekst wyniku ostatniego pola (`ERR: …` dla błędu). Każda nowa funkcja/operator/format dostaje tu test.
- `npm run test:e2e` → `tests/e2e/run.mjs`: testy interfejsu w prawdziwej przeglądarce (Playwright + Chromium). Sam uruchamia serwer Vite na porcie 3111,
  jeśli nie działa; argumenty to prefiksy nazw specyfikacji (`npm run test:e2e -- matrices`). Playwright: lokalnie (`npm i -D playwright && npx playwright install chromium`)
  albo globalnie – `lib.mjs::loadPlaywright()` szuka obu. Specyfikacje `*.spec.mjs`: `editing` (pisanie, undo, zaznaczanie), `symbols` (klik w operatory,
  nawiasy, kreski ułamka, pierwiastki, `:=`, `!`, konwersje klawiszami), `matrices`, `numbers` (notacje, zera, zakres: dokument/zaznaczone/edytowane, reset),
  `units`, `document` (widoki, siatka, marginesy, zoom, dokładanie stron), `dialogs` (funkcje, o programie, ustawienia, wyszukiwarka poleceń, właściwości,
  paski), `files` (Equation Break, schowek, cofanie, karty, pytanie o niezapisane zmiany), `operators` (menu Operatory, porównania i logika, skróty), `programming` (menu Programming, Enter, poziomy, skróty), `fixes` (regresje: stopień pierwiastka, kursor po cofnięciu, podgląd przeciągania między stronami). Pomocnicy `lib.mjs`: `newSheetPage`, `sheetBox`, `clickTool` (klika przycisk w menu Operatory), `typeField`
  (`>` = →, `\t` Tab, `\n` Enter), `typeKeys`, `deselect`, `regionTexts`, `clickCenter`.
  Wzorzec do nowych: Ctrl+N, `[data-testid=sheet-page]` → `boundingBox`, klik w arkusz = plusik, Escape zatwierdza i zostawia pole zaznaczone (stąd zakres paska
  opcji), klik w pustym miejscu odznacza. Pozycje menu Widok (`keepOpen`) nie zamykają menu. Wysokość arkusza rośnie, gdy plusik zejdzie na nową stronę
  (jedna kotwica `sheet-page`, nie jedna na stronę). Przyciski menu Operatory: najpierw `tool-operators`, potem np. `tool-\u0001b+` (użyj `clickTool`).
- Nie ma testów druku, okien natywnych Tauri ani pobierania/zapisu plików na dysk.

## 13. Pułapki i wskazówki

- `x^2-2` wpisane „na żywo” wstawia `-2` do wykładnika – wyjdź strzałką →. `/` po wpisaniu tworzy ułamek z poprzednim czynnikiem.
- `Tab` zatwierdza pole i idzie w prawo, `Enter` – w dół, **także w macierzy**; nowa kolumna to Shift+Spacja, nowy wiersz Shift+Enter.
- Zmiana kolejności typu węzła/AST bez aktualizacji przechodników daje ciche błędy – kompilator wskaże brakujące `case` tylko przy `switch` z wyczerpaniem.
- Wyświetlany minus to U+2212 – porównując tekst wyników w testach, zamieniaj go na `-` (robi to `tests/helpers.ts`).
- `evalSheet` nie jest wołany podczas edycji pola – nie zakładaj, że `kinds` odpowiada bieżącemu wpisowi.
- Zmienna modułowa `FMT` jest ustawiana na czas obliczania jednego pola; nie wołaj `formatNumber` poza `evalSheet` bez ustawienia formatu.

## 14. Ograniczenia i pomysły

- Brak: funkcji bez argumentów `f()`, warunków/pętli programowych, wykresów, całek/pochodnych/sum symbolicznych, wektoryzacji funkcji użytkownika
  (`f(v)` po elementach), rozwiązywania symbolicznego, edycji wyniku, eksportu do PDF/Word (druk przez przeglądarkę/system).
- Funkcje tylko rzeczywiste: `max, min, median, stdev, var, prod, sort, csort, rsort, rank, rref, mod, floor, ceil, round, trunc, sign, root, linterp…`.
- `eigenvals/eigenvecs`: przy powtarzających się wartościach własnych macierzy niesymetrycznej wektory mogą różnić się od Mathcada (dowolność bazy).
- Macierze zagnieżdżone: bez odwracania i wyznacznika. Zakres macierzy ≤ 40×40 w edytorze (`MAT_MAX`).
- Programowanie: `break`/`continue` poza pętlą i `else` bez `if` dają błąd; skróty Ctrl+… programowania pochodzą z listy skrótów Mathcad Prime i działają wyłącznie w edytowanym wzorze.
- Menu Operatory ma wyszarzone pozycje bez działania (rachunek różniczkowy, `∈`, `⊕`, `÷` w linii, `%`, iloczyn wektorowy, norma itd.). Ctrl+9/Ctrl+0 (`≤`/`≥` w Mathcadzie) zostają przy powiększaniu.


## 15. Tauri

Katalogu `src-tauri` nie ma w tym repozytorium. Frontend oczekuje po stronie Rust: komendy `launch_files`, zdarzenia `open-files` (single-instance),
wtyczek `fs`, `dialog`, okna bez ramki (`decorations: false`, `visible: false` – okno pokazuje `windowState.ts` po przywróceniu położenia).
Ikona programu: `public/icon64.png` (bez niej pokazuje się litera). Warstwa `src/platform/index.ts` wykrywa Tauri w czasie działania
(`window.__TAURI_INTERNALS__`) i udostępnia ten sam interfejs plików/okna/druku w przeglądarce.

### Uwagi z ostatnich poprawek
- Klik w zawartość podwzoru (stopień pierwiastka, licznik) nie aktywuje symbolu (`findOp` pomija symbol, jeśli pod wskaźnikiem jest `[data-seq]` zagnieżdżony w jego ciągu).
- Po cofnięciu/ponowieniu kursor wraca tam, gdzie był w danym stanie historii (`caretByMark` w `SheetView`).
- Wektor (macierz 1×n / n×1): Backspace/Delete w pustym elemencie usuwa go (`deleteEmptyVecCell`).
- Zaznaczenie komórek może obejmować jedną komórkę (`cells.a === ścieżka komórki`): Shift+strzałka przy zaznaczonej całej zawartości albo przeciągnięcie myszą poza komórkę.
- Podczas przeciągania strona pola dla `splitAcrossPages` liczona jest z pozycji po przesunięciu (inaczej powstawała przesunięta kopia).
