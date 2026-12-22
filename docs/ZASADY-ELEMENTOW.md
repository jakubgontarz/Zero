# Elementy wzoru – zasady dodawania nowych (dla człowieka i dla AI)

## Nazewnictwo

Wszystko, co w polu matematycznym jest **nie liczbą ani nazwą, lecz „symbolem”** – znaki działań (`+ − · :=`), `ᵀ`, `!`, kreska ułamka, daszek potęgi, znak i kreska pierwiastka, nawiasy, kreski wyznacznika, nawiasy macierzy, indeks `[ ]`, znaki złamania wiersza (`+↲` …) – nazywamy **symbolami działania** (w kodzie: `op`, „tryb edycji symbolu”, `isEditOp`, klasa CSS `mopedit`, atrybut DOM `data-opidx`).

Po zaznaczeniu (strzałkami lub **kliknięciem myszą**) symbol działania **pulsuje biało-niebiesko** i wolno go:

1. **zamienić na inny** naciskając klawisz (np. zaznaczony `+` i `/` → ułamek; zaznaczone `| |` i `(` → nawias; `+` i `-`/`*` → inne działanie),
2. **usunąć** (Backspace/Delete według zasad w `MathEdit.ts`: `deleteOp`),
3. użyć jako punktu, z którego strzałki idą dalej.

## Każdy nowy element (funkcja, działanie, struktura) musi spełnić WSZYSTKIE punkty

Brak któregokolwiek = element jest niedokończony. Przy każdej prośbie o nowy element sprawdź kolejno:

### A. Matematyka
- Typ węzła w `Worksheet.ts` (`MathNode`, ewentualnie `STRUCT_SEQS`, `sanitizeNodes` – plik zapisany i odczytany musi dawać ten sam element).
- Lekser/parser/ewaluator w `MathEval.ts`: token (`lex`), składnia (`Parser`), węzeł `Ast`, `evalAst`, a także **wszystkie przechodniki po drzewie** (`freeNames`, `collectRootVars`, `usesName` w `Builtins.ts` – kompilator TypeScript wskaże brakujące `case`).
- Błędy z czytelnym komunikatem po polsku i z `ids` węzła do podświetlenia na czerwono.
- Obsługa jednostek, macierzy (element po elemencie, jeśli ma sens) i liczb zespolonych (albo wyraźny komunikat „tylko rzeczywiste”).

### B. Wygląd (`MathView.tsx`, `math.css`)
- Każdy węzeł ma `data-ni={indeks}`.
- Każdy **symbol działania** ma `data-opidx={indeks węzła}` na elemencie, który faktycznie pulsuje (te same elementy dostają klasę `mopedit`). Dodatkowo:
  - `data-opside={0|1}` – gdy lewa i prawa strona to osobne elementy (nawiasy, kreski),
  - `data-opzone="top"` – gdy symbolem jest tylko pasek nad zawartością (kreska pierwiastka),
  - `data-opzone="edges"` – gdy symbolem są boki dużego elementu (nawiasy macierzy).
- Cienkie symbole (kreska, daszek) są klikalne dzięki powiększonemu obszarowi trafienia w `findOp` (`SheetView.tsx`); jeśli nowy symbol jest nietypowy, dopisz tam strefę.
- Styl pulsowania w `math.css` (`mpulse` / `mpulseb` / `mpulsebx`) – dopisz selektor nowego elementu.
- **Kolor symbolu:** wszystkie symbole (także znak złamania wiersza `↲`) są czarne jak reszta wzoru – żadnych własnych kolorów (nie wolno np. niebieskiego dla symbolu pomocniczego).
- **Błąd a aktywny symbol:** czerwień błędu (`merr-obj`) wolno stosować tylko do symbolu, który **nie jest** aktywowany. Aktywowany symbol ma pulsować biało-niebiesko także wtedy, gdy jest w polu z błędem. Dlatego każda reguła `.merr-obj` dotycząca symbolu ma mieć `:not(.mopedit)` (a gdy pulsowanie zmienia `border-color`, a błąd ustawia kolor jawnie, tym bardziej – jawny kolor błędu nie może wygrać z animacją).
- Wysokość i położenie symboli pomocniczych (np. nawias indeksu `midx-b`) dobieraj tak, by nie wystawały ponad/pod wiersz bardziej niż to konieczne.
- Jeśli element jest zawsze obecny w DOM (nawet poza edycją), użyj `visibility: hidden`, a nie `display: none` – inaczej nie da się go kliknąć.

### C. Klawiatura (`MathEdit.ts`)
- Operatory dwuargumentowe o niskim priorytecie (porównania, `∧ ∨`, `¬`) mają wspólny predykat `isRel`; priorytet w zaznaczeniu to `prec`/`needsParen`.
- `isOp` / `isPost` / `isEditOp` / `opFirst` – wpisz element w odpowiednie predykaty (czy kursor staje na nim najpierw jako na symbolu, czy to operator pomiędzy operandami, czy postfiks jak `ᵀ`, `!`).
- `moveLeft` / `moveRight` – po drodze kursor ma stawać na symbolu (`caret.op = true`, `caret.side` dla nawiasów).
- `typeKey` – klawisz wstawiający element; przy zaznaczonym symbolu klawisz ma go **zamieniać** (tablice `OP_TARGET`, `PAREN_TARGET`, funkcja zamiany symbolu).
- `deleteOp` / `backspace` / `del` – zasady usuwania (czy rozwija zawartość, czy usuwa całość).
- `nodesToText` / schowek / wklejanie – element ma się kopiować i wklejać oraz mieć zapis tekstowy.

### D. Mysz (`SheetView.tsx`)
- Kliknięcie dokładnie w symbol ustawia `caret.op` (obsługuje to `findOp` w `hitTest` na podstawie `data-opidx`). Sprawdź w przeglądarce, że kliknięcie w **dowolny** symbol nowego elementu go aktywuje, a kliknięcie w jego zawartość (liczbę, nazwę) – nie.
- Kliknięcie w zawartość podwzoru (stopień pierwiastka, licznik, mianownik) **nie** aktywuje symbolu: `findOp` pomija symbol, gdy pod wskaźnikiem jest `[data-seq]` zagnieżdżony w ciągu tego symbolu.
- Przeciąganie myszą po zawartości zaznacza tekst jak dotąd; kliknięty symbol nie zaczyna zaznaczania.

### E. Dokumentacja i testy
- Opis w `README.md` (składnia, przykład, ograniczenia), przycisk w menu „Operatory” (`OPERATOR_GROUPS` w `OperatorsMenu.tsx`) i wpis w `docs/FUNKCJE.md` (generator `tools/gen-functions-doc.ts`).
- Test logiki (`npx tsx`, wzorem `/tmp/t/mtNN.ts` – budowa ciała przez `ME.typeKey`, obliczenie `evalSheet`) i test w przeglądarce (Playwright): wpisanie, kliknięcie symbolu (liczba elementów `.mopedit`), zamiana klawiszem, obliczenie, zapis/odczyt pliku.
- Test kolorów: symbol czarny w stanie spoczynku (`getComputedStyle`), aktywny w polu z błędem pulsuje (nie jest czerwony).
- `npx tsc --noEmit` i `npx vite build` bez błędów.

## Gotowy fragment do wklejenia w prompcie dla AI

> Dodaj do programu nowy element: **<opis>**. Zastosuj się do pliku `docs/ZASADY-ELEMENTOW.md`: element ma działać matematycznie (parser, ewaluator, błędy, jednostki, macierze, liczby zespolone), mieć symbol działania pulsujący biało-niebiesko (`data-opidx`, `mopedit`), dawać się zaznaczyć strzałkami **i kliknięciem myszą**, zamieniać na inny element po naciśnięciu klawisza gdy jest zaznaczony, usuwać według zasad Backspace/Delete, kopiować i wklejać oraz zapisywać do pliku. Opisz go w README i sprawdź testem logiki oraz testem w przeglądarce. Nie używaj agentów AI.

- Słowa kluczowe programowania, `←` i `∈` są operatorami (`isProgCh`): `isOp`, `isStrongOp`, `isEditOp`; słowa kluczowe są przedrostkowe (`isUnary`), a miejsce na operand mają tylko `KW_EXPR`. Blok `prog` jest elementem z symbolem (lewa kreska, `opFirst`) – poruszanie się po liniach jak po komórkach macierzy, Backspace na pustej linii usuwa linię, a w pustym programie – program.
- Zaznaczenie w programie: jasnoniebieskie (`Caret.lines`), bez szarego obszaru; szare kreski po prawej nigdy nie zmieniają koloru; podwójna kreska bloku ma 3 stany strzałek (przed kreską → zaznaczona, pulsuje biało-niebiesko → wnętrze).
