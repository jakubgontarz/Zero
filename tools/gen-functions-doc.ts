import { BUILTINS, CATEGORY_ORDER, CONSTANTS } from '../src/core/Builtins.ts';
let out = '# Funkcje wbudowane\n\n_Plik generowany z rejestru `BUILTINS` (`src/core/Builtins.ts`) poleceniem `npm run docs:functions` – nie edytuj go ręcznie._\n\nNazwa przed nawiasem to wywołanie funkcji: `sin(x)`, `max(a, b, c)`. Funkcje użytkownika (`f(x) := …`) i zmienne o tej samej nazwie mają pierwszeństwo przed wbudowanymi. Kąty w radianach (`30·deg` = 30°). Silnię zapisujemy wykrzyknikiem (`n!`, także `(a+b)!`). Funkcje liczbowe działają też na macierzach (element po elemencie). Funkcje elementarne (trygonometryczne, hiperboliczne, `exp`, `ln`, `log`, `sqrt`) przyjmują też liczby zespolone, a poza dziedziną rzeczywistą dają wynik zespolony (`asin(2)`, `ln(−1)`). Argumenty trygonometryczne, wykładnicze i logarytmiczne muszą być bez jednostki; `abs`, `max`, `min`, `sum`, `mean`, `sqrt`, `mod`, `lsolve` itd. zachowują jednostki. Lista jest też w programie: **Pomoc › Funkcje wbudowane…**\n';
for (const cat of CATEGORY_ORDER) {
  out += `\n### ${cat}\n\n| Zapis | Opis |\n|---|---|\n`;
  for (const [n, b] of Object.entries(BUILTINS)) if (b.cat === cat) out += `| \`${b.sig.replace(/\|/g,'\\|')}\` | ${b.doc.replace(/\|/g,'\\|')} |\n`;
}
out += `
### Operatory porównania i logiczne

Wynik to **1** (prawda) albo **0** (fałsz). Menu **Operatory › Porównania** albo klawiatura:

| Znak | Znaczenie | Klawisze |
|---|---|---|
| \`<\` \`>\` | mniejsze, większe | \`<\` \`>\` |
| \`≤\` \`≥\` | mniejsze lub równe, większe lub równe | \`<\` i zaraz \`=\`; \`>\` i zaraz \`=\` |
| \`=\` (gruby) | logiczne „równe” (zwykłe \`=\` pokazuje wynik) | \`Ctrl+=\` |
| \`≠\` | różne | \`Ctrl+3\` |
| \`∧\` | i (oba niezerowe) | \`Ctrl+Shift+7\` |
| \`∨\` | lub (choć jeden niezerowy) | \`Ctrl+Shift+2\` |
| \`¬\` | negacja (1 dla zera, inaczej 0) | \`Ctrl+Shift+1\` |

Przykład: \`1<2=\` → 1, \`1>2=\` → 0. Każda liczba różna od zera jest prawdą. Priorytet od najsłabszego: \`∨\`, \`∧\`, \`¬\`, porównania, \`+ −\`, reszta. Łańcuch \`a<b<c\` to \`(a<b)∧(b<c)\`; \`¬a<b\` to \`¬(a<b)\`. Na macierzach działają element po elemencie (te same wymiary albo liczba i macierz). Jednostki muszą być zgodne (\`100 cm = 1 m\` → 1), a liczby porównuje się z tolerancją względną 1e-12 (\`0.1+0.2 = 0.3\` → 1). Liczby zespolone można porównywać tylko na \`=\` i \`≠\`.

### Programowanie (menu Programming)

Przycisk **Programming** wstawia operatory jak w Mathcad Prime. Program to kolumna linii (zaczyna się od jednej); Enter dodaje linię pod bieżącą (na początku linii – przed nią), a poziom następnej linii wybiera się, klikając w szczelinę między szarymi kreskami po prawej stronie linii (albo strzałkami → ←; kreski obejmują całą instrukcję od dwóch linii, są zawsze szare). Strzałka → przed blokiem: kursor przed podwójną kreską → kreska zaznaczona (pulsuje biało-niebiesko) → wnętrze. Linie z zagnieżdżeniem zaznacza się przeciągnięciem myszą (jasnoniebieskie). Dolna linia instrukcji i znak \`∈\` we \`for\` są z nią związane i znikają razem z nią. Wartością programu jest argument \`return\` albo ostatnio obliczone wyrażenie; zmienne lokalne (\`←\`) nie wychodzą poza program.

| Operator | Znaczenie | Klawisze |
|---|---|---|
| \`‖\` | nowy program / nowa linia | \`]\`, Enter w programie |
| \`←\` | przypisanie lokalne | \`{\` |
| \`if\` | wykonaj linie niżej, gdy warunek jest różny od zera | \`}\` |
| \`else if\` | gdy poprzednie gałęzie nie zadziałały i warunek jest prawdziwy | \`Ctrl+;\` |
| \`also if\` | warunek niezależny od poprzednich gałęzi (nie łączy się z \`else if\` w jednym \`if\`) | \`Ctrl+Shift+?\` |
| \`else\` | gdy poprzednie gałęzie nie zadziałały (musi być ostatnie) | \`Ctrl+Shift+}\` |
| \`while\` | pętla, dopóki warunek jest prawdziwy | \`Ctrl+]\` |
| \`for\` | \`for i ∈ zakres\`; wektor/macierz element po elemencie (kolumnami) | \`Ctrl+Shift+"\` |
| \`break\` / \`continue\` | przerwij pętlę / następny obieg | \`Ctrl+Shift+{\` / \`Ctrl+Shift+:\` |
| \`return\` | zwróć wartość i zakończ program | \`Ctrl+\\\` |
| \`try\` / \`on error\` | wykonaj; w razie błędu wykonaj gałąź \`on error\` | \`Ctrl+[\` |

Limit: 1 000 000 kroków na uruchomienie programu (zabezpieczenie przed pętlą nieskończoną), 300 linii, 12 poziomów.
`;
out += '\n### Stałe\n\n| Nazwa | Znaczenie |\n|---|---|\n';
for (const [n, c] of Object.entries(CONSTANTS)) out += `| \`${n}\` | ${c.doc} |\n`;
out += '\nUwagi: `polyroots` zwraca wszystkie pierwiastki (także zespolone); `max`, `min`, `median`, `stdev`, `var`, `prod`, `sort`, `mod`, `floor`, `round`, `rank`, `rref`, `root` wymagają liczb rzeczywistych; `eigenvals`/`eigenvecs` działają dla macierzy symetrycznych, niesymetrycznych i zespolonych (wartości malejąco; wektory długości 1 z dodatnią pierwszą niezerową składową – jak w Mathcadzie); `root(f(x), x)` wymaga wartości początkowej zmiennej (`x := 1`), a `root(f(x), x, a, b)` szuka w przedziale; `root(z, n)` to pierwiastek n-tego stopnia. Tolerancja `TOL` nie jest używana – wyniki `root` są liczone z dużą dokładnością. Nazwa wbudowana nie może być użyta jako zmienna przed nawiasem (np. `min(…)`), ale `min` bez nawiasu nadal oznacza minuty.\n';
console.log(out);
const n = Object.keys(BUILTINS).length; console.error('funkcji:', n); void n;
