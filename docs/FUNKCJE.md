# Funkcje wbudowane

_Plik generowany z rejestru `BUILTINS` (`src/core/Builtins.ts`) poleceniem `npm run docs:functions` – nie edytuj go ręcznie._

Nazwa przed nawiasem to wywołanie funkcji: `sin(x)`, `max(a, b, c)`. Funkcje użytkownika (`f(x) := …`) i zmienne o tej samej nazwie mają pierwszeństwo przed wbudowanymi. Kąty w radianach (`30·deg` = 30°). Silnię zapisujemy wykrzyknikiem (`n!`, także `(a+b)!`). Funkcje liczbowe działają też na macierzach (element po elemencie). Funkcje elementarne (trygonometryczne, hiperboliczne, `exp`, `ln`, `log`, `sqrt`) przyjmują też liczby zespolone, a poza dziedziną rzeczywistą dają wynik zespolony (`asin(2)`, `ln(−1)`). Argumenty trygonometryczne, wykładnicze i logarytmiczne muszą być bez jednostki; `abs`, `max`, `min`, `sum`, `mean`, `sqrt`, `mod`, `lsolve` itd. zachowują jednostki. Lista jest też w programie: **Pomoc › Funkcje wbudowane…**

### Trygonometryczne

| Zapis | Opis |
|---|---|
| `sin(x)` | sinus (kąt w radianach) |
| `cos(x)` | cosinus |
| `tan(x)` | tangens |
| `sec(x)` | secans = 1/cos |
| `csc(x)` | cosecans = 1/sin |
| `cot(x)` | cotangens = 1/tan |
| `asin(x)` | arcus sinus w radianach; dla \|x\| > 1 wynik zespolony (asin 2 = 1,571 − 1,317i) |
| `acos(x)` | arcus cosinus w radianach; dla \|x\| > 1 wynik zespolony |
| `atan(x)` | arcus tangens, wynik w radianach |
| `acot(x)` | arcus cotangens, wynik w radianach (0…π) |
| `atan2(x, y)` | kąt punktu (x, y) względem osi x, w radianach (−π…π); x i y w tej samej jednostce |

### Hiperboliczne

| Zapis | Opis |
|---|---|
| `sinh(x)` | sinus hiperboliczny |
| `cosh(x)` | cosinus hiperboliczny |
| `tanh(x)` | tangens hiperboliczny |
| `asinh(x)` | area sinus hiperboliczny |
| `acosh(x)` | area cosinus hiperboliczny (dla x < 1 wynik zespolony) |
| `atanh(x)` | area tangens hiperboliczny (dla \|x\| ≥ 1 wynik zespolony) |

### Wykładnicze i logarytmy

| Zapis | Opis |
|---|---|
| `exp(x)` | e do potęgi x |
| `ln(x)` | logarytm naturalny (dla x < 0 wynik zespolony) |
| `log(x) albo log(x, b)` | logarytm dziesiętny albo przy podstawie b (dla x < 0 wynik zespolony) |
| `sqrt(x)` | pierwiastek kwadratowy (zachowuje jednostki, np. sqrt(4·m^2) = 2 m) |

### Liczby

| Zapis | Opis |
|---|---|
| `abs(x)` | wartość bezwzględna, a dla liczby zespolonej moduł (zachowuje jednostkę; dla macierzy każdy element) |
| `sign(x)` | znak liczby: −1, 0 albo 1 |
| `floor(x)` | największa liczba całkowita ≤ x (x bez jednostki) |
| `ceil(x)` | najmniejsza liczba całkowita ≥ x (x bez jednostki) |
| `trunc(x)` | część całkowita (odcięcie ułamka) |
| `round(x) albo round(x, n)` | zaokrąglenie do całkości albo do n miejsc po przecinku |
| `mod(x, y)` | reszta z dzielenia x przez y (znak jak x); x i y w tej samej jednostce |
| `combin(n, k)` | liczba kombinacji (symbol Newtona n po k) |
| `permut(n, k)` | liczba wariacji bez powtórzeń (n!/(n−k)!) |
| `gcd(a, b, …)` | największy wspólny dzielnik liczb całkowitych (dla jednego argumentu – ta liczba) |
| `lcm(a, b, …)` | najmniejsza wspólna wielokrotność liczb całkowitych (dla jednego argumentu – ta liczba) |

### Liczby zespolone

| Zapis | Opis |
|---|---|
| `Re(z)` | część rzeczywista liczby zespolonej (zachowuje jednostkę) |
| `Im(z)` | część urojona liczby zespolonej (zachowuje jednostkę) |
| `arg(z)` | argument (kąt) liczby zespolonej w radianach, −π…π |
| `conj(z)` | liczba sprzężona |

### Statystyka

| Zapis | Opis |
|---|---|
| `max(a, b, …)` | największy element wszystkich argumentów (liczb i macierzy; wspólna jednostka) |
| `min(a, b, …)` | najmniejszy element wszystkich argumentów |
| `sum(a, b, …)` | suma wszystkich elementów argumentów |
| `prod(a, b, …)` | iloczyn wszystkich elementów argumentów (liczby bez jednostki) |
| `mean(a, b, …)` | średnia arytmetyczna wszystkich elementów |
| `median(a, b, …)` | mediana wszystkich elementów |
| `stdev(a, b, …)` | odchylenie standardowe populacji (dzielenie przez n) |
| `Stdev(a, b, …)` | odchylenie standardowe próbki (dzielenie przez n−1) |
| `var(a, b, …)` | wariancja populacji (dzielenie przez n) |
| `Var(a, b, …)` | wariancja próbki (dzielenie przez n−1) |

### Macierze i wektory

| Zapis | Opis |
|---|---|
| `rows(A)` | liczba wierszy macierzy |
| `cols(A)` | liczba kolumn macierzy |
| `length(v)` | liczba elementów wektora |
| `last(v)` | indeks ostatniego elementu wektora (uwzględnia ORIGIN) |
| `identity(n)` | macierz jednostkowa n×n |
| `diag(v)` | macierz diagonalna z elementami wektora na przekątnej |
| `tr(A)` | ślad macierzy kwadratowej (suma elementów przekątnej) |
| `stack(A, B, …)` | łączy macierze jedna pod drugą (ta sama liczba kolumn) |
| `augment(A, B, …)` | łączy macierze obok siebie (ta sama liczba wierszy) |
| `submatrix(A, ir, jr, ic, jc)` | fragment macierzy: wiersze ir…jr i kolumny ic…jc (numeracja od ORIGIN) |
| `sort(v)` | wektor posortowany rosnąco |
| `reverse(A)` | odwraca kolejność elementów wektora (dla macierzy: kolejność wierszy) |
| `csort(A, n)` | sortuje wiersze macierzy rosnąco według kolumny n |
| `rsort(A, n)` | sortuje kolumny macierzy rosnąco według wiersza n |
| `cross(u, v)` | iloczyn wektorowy dwóch wektorów trójelementowych |
| `norme(A)` | norma euklidesowa (Frobeniusa): pierwiastek z sumy kwadratów modułów elementów |
| `norm1(A)` | norma 1: największa suma modułów w kolumnie |
| `normi(A)` | norma nieskończoność: największa suma modułów w wierszu |
| `rank(A)` | rząd macierzy |
| `rref(A)` | postać schodkowa zredukowana (eliminacja Gaussa–Jordana); wynik bez jednostki |

### Równania i algebra

| Zapis | Opis |
|---|---|
| `eigenvals(A)` | wartości własne macierzy kwadratowej, także niesymetrycznej i zespolonej (wektor, malejąco wg części rzeczywistej) |
| `eigenvecs(A)` | wektory własne macierzy kwadratowej (kolumny długości 1; pierwsza niezerowa składowa dodatnia; kolejność jak w eigenvals) |
| `linterp(vx, vy, x)` | interpolacja liniowa punktów (vx rosnące, vy); poza zakresem – ekstrapolacja z krańcowego odcinka |
| `lsolve(M, v)` | rozwiązanie układu równań liniowych M·x = v (jednostki są uwzględniane) |
| `polyroots(v)` | wszystkie pierwiastki wielomianu v₀ + v₁x + v₂x² + … (także zespolone; współczynniki od wyrazu wolnego, bez jednostek); wynik: wektor |
| `root(f(x), x) · root(f(x), x, a, b) · root(z, n)` | pierwiastek równania f(x) = 0: z wartości początkowej zmiennej x (root(f(x), x)) albo w przedziale [a, b] (root(f(x), x, a, b)); root(z, n) to pierwiastek n-tego stopnia z z |

### Operatory porównania i logiczne

Wynik to **1** (prawda) albo **0** (fałsz). Menu **Operatory › Porównania** albo klawiatura:

| Znak | Znaczenie | Klawisze |
|---|---|---|
| `<` `>` | mniejsze, większe | `<` `>` |
| `≤` `≥` | mniejsze lub równe, większe lub równe | `<` i zaraz `=`; `>` i zaraz `=` |
| `=` (gruby) | logiczne „równe” (zwykłe `=` pokazuje wynik) | `Ctrl+=` |
| `≠` | różne | `Ctrl+3` |
| `∧` | i (oba niezerowe) | `Ctrl+Shift+7` |
| `∨` | lub (choć jeden niezerowy) | `Ctrl+Shift+2` |
| `¬` | negacja (1 dla zera, inaczej 0) | `Ctrl+Shift+1` |

Przykład: `1<2=` → 1, `1>2=` → 0. Każda liczba różna od zera jest prawdą. Priorytet od najsłabszego: `∨`, `∧`, `¬`, porównania, `+ −`, reszta. Łańcuch `a<b<c` to `(a<b)∧(b<c)`; `¬a<b` to `¬(a<b)`. Na macierzach działają element po elemencie (te same wymiary albo liczba i macierz). Jednostki muszą być zgodne (`100 cm = 1 m` → 1), a liczby porównuje się z tolerancją względną 1e-12 (`0.1+0.2 = 0.3` → 1). Liczby zespolone można porównywać tylko na `=` i `≠`.

### Programowanie (menu Programming)

Przycisk **Programming** wstawia operatory jak w Mathcad Prime. Program to kolumna linii (zaczyna się od jednej); Enter dodaje linię pod bieżącą (na początku linii – przed nią), a poziom następnej linii wybiera się, klikając w szczelinę między szarymi kreskami po prawej stronie linii (albo strzałkami → ←; kreski obejmują całą instrukcję od dwóch linii, są zawsze szare). Strzałka → przed blokiem: kursor przed podwójną kreską → kreska zaznaczona (pulsuje biało-niebiesko) → wnętrze. Linie z zagnieżdżeniem zaznacza się przeciągnięciem myszą (jasnoniebieskie). Dolna linia instrukcji i znak `∈` we `for` są z nią związane i znikają razem z nią. Wartością programu jest argument `return` albo ostatnio obliczone wyrażenie; zmienne lokalne (`←`) nie wychodzą poza program.

| Operator | Znaczenie | Klawisze |
|---|---|---|
| `‖` | nowy program / nowa linia | `]`, Enter w programie |
| `←` | przypisanie lokalne | `{` |
| `if` | wykonaj linie niżej, gdy warunek jest różny od zera | `}` |
| `else if` | gdy poprzednie gałęzie nie zadziałały i warunek jest prawdziwy | `Ctrl+;` |
| `also if` | warunek niezależny od poprzednich gałęzi (nie łączy się z `else if` w jednym `if`) | `Ctrl+Shift+?` |
| `else` | gdy poprzednie gałęzie nie zadziałały (musi być ostatnie) | `Ctrl+Shift+}` |
| `while` | pętla, dopóki warunek jest prawdziwy | `Ctrl+]` |
| `for` | `for i ∈ zakres`; wektor/macierz element po elemencie (kolumnami) | `Ctrl+Shift+"` |
| `break` / `continue` | przerwij pętlę / następny obieg | `Ctrl+Shift+{` / `Ctrl+Shift+:` |
| `return` | zwróć wartość i zakończ program | `Ctrl+\` |
| `try` / `on error` | wykonaj; w razie błędu wykonaj gałąź `on error` | `Ctrl+[` |

Limit: 1 000 000 kroków na uruchomienie programu (zabezpieczenie przed pętlą nieskończoną), 300 linii, 12 poziomów.

### Stałe

| Nazwa | Znaczenie |
|---|---|
| `π` | liczba π |
| `pi` | liczba π (zapis ASCII) |
| `e` | podstawa logarytmu naturalnego |
| `deg` | stopień kątowy w radianach (30·deg) |

Uwagi: `polyroots` zwraca wszystkie pierwiastki (także zespolone); `max`, `min`, `median`, `stdev`, `var`, `prod`, `sort`, `mod`, `floor`, `round`, `rank`, `rref`, `root` wymagają liczb rzeczywistych; `eigenvals`/`eigenvecs` działają dla macierzy symetrycznych, niesymetrycznych i zespolonych (wartości malejąco; wektory długości 1 z dodatnią pierwszą niezerową składową – jak w Mathcadzie); `root(f(x), x)` wymaga wartości początkowej zmiennej (`x := 1`), a `root(f(x), x, a, b)` szuka w przedziale; `root(z, n)` to pierwiastek n-tego stopnia. Tolerancja `TOL` nie jest używana – wyniki `root` są liczone z dużą dokładnością. Nazwa wbudowana nie może być użyta jako zmienna przed nawiasem (np. `min(…)`), ale `min` bez nawiasu nadal oznacza minuty.

