/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Funkcje wbudowane (jak w Mathcadzie). Rejestr `BUILTINS` jest sprawdzany w `evalCall` (MathEval.ts), gdy nazwa przed nawiasem
 * nie jest funkcją użytkownika ani zmienną. Dopisanie funkcji to jedno wywołanie `def(...)`; lista w dokumentacji i w oknie
 * Pomoc › Funkcje wbudowane powstaje z tego samego rejestru.
 */

import {
  MathError,
  NESTERR,
  binOp,
  checkNum,
  cOf,
  NODIM,
  evalAst,
  fromC,
  invert,
  isMat,
  isScalar,
  mkMat,
  originOf,
  powerV,
  sameDim,
  sc,
  scalar,
  scx,
  scalePref,
  scaleDim,
  toIndex,
  walkStmts,
} from './MathEval.ts';
import type { Ast, Env, Mat, Val, Value } from './MathEval.ts';
import { cabs, cacos, cacosh, casin, casinh, catan, catanh, cconj, ccos, ccosh, cdiv, cexp, clog, csin, csinh, csqrt, ctan, ctanh, carg, type C } from './Complex.ts';

export interface Ctx {
  env: Env;
  /** identyfikatory nazwy funkcji we wzorze (do wskazania błędu) */
  ids: string[];
}

export interface Builtin {
  cat: string;
  sig: string;
  doc: string;
  min: number;
  max: number;
  /** funkcja zwykła: argumenty są policzone przed wywołaniem */
  fn?: (a: Value[], x: Ctx) => Value;
  /** funkcja z argumentami „nieobliczonymi” (wyrażenie i zmienna, np. root) */
  lazy?: (a: Ast[], x: Ctx) => Value;
}

export const BUILTINS: Record<string, Builtin> = {};

const CAT = {
  trig: 'Trygonometryczne',
  hyp: 'Hiperboliczne',
  exp: 'Wykładnicze i logarytmy',
  num: 'Liczby',
  stat: 'Statystyka',
  mat: 'Macierze i wektory',
  alg: 'Równania i algebra',
  cx: 'Liczby zespolone',
};

function def(name: string, cat: string, sig: string, doc: string, min: number, max: number, fn: (a: Value[], x: Ctx) => Value): void {
  BUILTINS[name] = { cat, sig, doc, min, max, fn };
}
function defLazy(name: string, cat: string, sig: string, doc: string, min: number, max: number, lazy: (a: Ast[], x: Ctx) => Value): void {
  BUILTINS[name] = { cat, sig, doc, min, max, lazy };
}

/** Stałe wbudowane (zmienna użytkownika o tej samej nazwie ma pierwszeństwo). */
export const CONSTANTS: Record<string, { v: number; doc: string }> = {
  π: { v: Math.PI, doc: 'liczba π' },
  pi: { v: Math.PI, doc: 'liczba π (zapis ASCII)' },
  e: { v: Math.E, doc: 'podstawa logarytmu naturalnego' },
  deg: { v: Math.PI / 180, doc: 'stopień kątowy w radianach (30·deg)' },
};

// ------------------------------------------------------------------------------------------------
// Pomocnicze
// ------------------------------------------------------------------------------------------------

/** Argument będący liczbą bez jednostki. */
function dimless(x: Value, name: string): number {
  const v = sc(x);
  if (!isScalar(v.d)) throw new MathError(`Argument funkcji ${name} musi być bez jednostki`);
  return v.v;
}

/** Argument będący liczbą (także zespoloną) bez jednostki. */
function dimlessC(x: Val, name: string): C {
  if (!isScalar(x.d)) throw new MathError(`Argument funkcji ${name} musi być bez jednostki`);
  return cOf(x);
}

/** Funkcja liczby stosowana do liczby albo do każdego elementu macierzy. */
function mapV(x: Value, g: (v: Val) => Val): Value {
  if (isMat(x)) {
    if (x.v.some((e) => e.nest)) throw new MathError(NESTERR);
    return mkMat(x.r, x.c, x.v.map(g));
  }
  return g(scx(x));
}

const NOCX = (name: string): MathError => new MathError(`Funkcja ${name} nie obsługuje liczb zespolonych`);
const realOnly = (vals: Val[], name: string): void => {
  if (vals.some((e) => e.im)) throw NOCX(name);
};

/** Wszystkie liczby z argumentów (macierze rozpakowane), z kontrolą wspólnej jednostki. */
function flat(args: Value[], name: string, sameUnit = true, allowCx = false): Val[] {
  const out: Val[] = [];
  for (const a of args) {
    if (isMat(a)) {
      if (a.v.some((e) => e.nest)) throw new MathError(NESTERR);
      out.push(...a.v);
    } else out.push(scx(a));
  }
  if (!out.length) throw new MathError(`Funkcja ${name} nie ma żadnych danych`);
  if (!allowCx) realOnly(out, name);
  if (sameUnit && !out.every((e) => sameDim(e.d, out[0].d))) throw new MathError(`Elementy argumentów funkcji ${name} muszą mieć tę samą jednostkę`);
  return out;
}

function asMat(x: Value, name: string): Mat {
  if (!isMat(x)) throw new MathError(`Argumentem funkcji ${name} musi być macierz albo wektor`);
  if (x.v.some((e) => e.nest)) throw new MathError(NESTERR);
  return x;
}
/** Macierz z liczby (1×1) albo macierzy. */
const asMat1 = (x: Value, name: string): Mat => (isMat(x) ? asMat(x, name) : mkMat(1, 1, [scx(x)]));
function asVec(x: Value, name: string): Mat {
  const m = asMat(x, name);
  if (m.r !== 1 && m.c !== 1) throw new MathError(`Argumentem funkcji ${name} musi być wektor`);
  return m;
}
/** Liczby macierzy (jednostka wspólna). */
function plain(m: Mat, name: string): { a: number[]; d: Val } {
  realOnly(m.v, name);
  if (!m.v.every((e) => sameDim(e.d, m.v[0].d))) throw new MathError(`Elementy macierzy w funkcji ${name} muszą mieć tę samą jednostkę`);
  return { a: m.v.map((e) => e.v), d: m.v[0] };
}
function integer(x: Value, name: string, min = 0): number {
  const v = dimless(x, name);
  if (!Number.isInteger(v) || v < min) throw new MathError(`Argument funkcji ${name} musi być liczbą całkowitą ≥ ${min}`);
  return v;
}
const same = (x: Val, y: Val, name: string): void => {
  if (!sameDim(x.d, y.d)) throw new MathError(`Argumenty funkcji ${name} muszą mieć tę samą jednostkę`);
};

// ------------------------------------------------------------------------------------------------
// Trygonometria, funkcje hiperboliczne, wykładnicze
// ------------------------------------------------------------------------------------------------

/** Funkcja jednej zmiennej: wersja rzeczywista `f` (gdy wynik jest liczbą) i zespolona `fc` (poza dziedziną rzeczywistą albo dla argumentu zespolonego). */
function f1(name: string, cat: string, doc: string, f: (x: number) => number, fc: (z: C) => C): void {
  def(name, cat, `${name}(x)`, doc, 1, 1, (a) =>
    mapV(a[0], (v) => {
      const z = dimlessC(v, name);
      if (!z[1]) {
        const r = f(z[0]);
        if (Number.isFinite(r)) return scalar(r);
      }
      const w = fc(z);
      if (!Number.isFinite(w[0]) || !Number.isFinite(w[1])) throw new MathError('Wynik nie jest liczbą');
      return fromC(w, { d: NODIM, p: {} });
    }),
  );
}
f1('sin', CAT.trig, 'sinus (kąt w radianach)', Math.sin, csin);
f1('cos', CAT.trig, 'cosinus', Math.cos, ccos);
f1('tan', CAT.trig, 'tangens', Math.tan, ctan);
f1('sec', CAT.trig, 'secans = 1/cos', (x) => 1 / Math.cos(x), (z) => cdiv([1, 0], ccos(z)));
f1('csc', CAT.trig, 'cosecans = 1/sin', (x) => 1 / Math.sin(x), (z) => cdiv([1, 0], csin(z)));
f1('cot', CAT.trig, 'cotangens = 1/tan', (x) => 1 / Math.tan(x), (z) => cdiv([1, 0], ctan(z)));
f1('asin', CAT.trig, 'arcus sinus w radianach; dla |x| > 1 wynik zespolony (asin 2 = 1,571 − 1,317i)', Math.asin, casin);
f1('acos', CAT.trig, 'arcus cosinus w radianach; dla |x| > 1 wynik zespolony', Math.acos, cacos);
f1('atan', CAT.trig, 'arcus tangens, wynik w radianach', Math.atan, catan);
f1('acot', CAT.trig, 'arcus cotangens, wynik w radianach (0…π)', (x) => Math.PI / 2 - Math.atan(x), (z) => [Math.PI / 2 - catan(z)[0], -catan(z)[1]]);
def('atan2', CAT.trig, 'atan2(x, y)', 'kąt punktu (x, y) względem osi x, w radianach (−π…π); x i y w tej samej jednostce', 2, 2, (a) => {
  const x = sc(a[0]);
  const y = sc(a[1]);
  same(x, y, 'atan2');
  return scalar(Math.atan2(y.v, x.v));
});
f1('sinh', CAT.hyp, 'sinus hiperboliczny', Math.sinh, csinh);
f1('cosh', CAT.hyp, 'cosinus hiperboliczny', Math.cosh, ccosh);
f1('tanh', CAT.hyp, 'tangens hiperboliczny', Math.tanh, ctanh);
f1('asinh', CAT.hyp, 'area sinus hiperboliczny', Math.asinh, casinh);
f1('acosh', CAT.hyp, 'area cosinus hiperboliczny (dla x < 1 wynik zespolony)', Math.acosh, cacosh);
f1('atanh', CAT.hyp, 'area tangens hiperboliczny (dla |x| ≥ 1 wynik zespolony)', Math.atanh, catanh);
f1('exp', CAT.exp, 'e do potęgi x', Math.exp, cexp);
f1('ln', CAT.exp, 'logarytm naturalny (dla x < 0 wynik zespolony)', (x) => (x > 0 ? Math.log(x) : NaN), clog);
def('log', CAT.exp, 'log(x) albo log(x, b)', 'logarytm dziesiętny albo przy podstawie b (dla x < 0 wynik zespolony)', 1, 2, (a) => {
  const bz = a.length > 1 ? dimlessC(scx(a[1]), 'log') : ([10, 0] as C);
  const lb = clog(bz);
  if (lb[0] === 0 && lb[1] === 0) throw new MathError('Niepoprawna podstawa logarytmu');
  return mapV(a[0], (v) => {
    const z = dimlessC(v, 'log');
    if (z[0] === 0 && z[1] === 0) throw new MathError('Logarytm zera nie istnieje');
    const w = cdiv(clog(z), lb);
    return fromC(Math.abs(w[1]) < 1e-15 * (1 + Math.abs(w[0])) && !z[1] && !bz[1] ? [w[0], 0] : w, { d: NODIM, p: {} });
  });
});
def('sqrt', CAT.exp, 'sqrt(x)', 'pierwiastek kwadratowy (zachowuje jednostki, np. sqrt(4·m^2) = 2 m)', 1, 1, (a) => mapV(a[0], (v) => powerV(v, scalar(0.5))));
def('Re', CAT.cx, 'Re(z)', 'część rzeczywista liczby zespolonej (zachowuje jednostkę)', 1, 1, (a) => mapV(a[0], (v) => ({ v: v.v, d: v.d, p: v.p })));
def('Im', CAT.cx, 'Im(z)', 'część urojona liczby zespolonej (zachowuje jednostkę)', 1, 1, (a) => mapV(a[0], (v) => ({ v: v.im ?? 0, d: v.d, p: v.p })));
def('arg', CAT.cx, 'arg(z)', 'argument (kąt) liczby zespolonej w radianach, −π…π', 1, 1, (a) => mapV(a[0], (v) => scalar(carg(cOf(v)))));
def('conj', CAT.cx, 'conj(z)', 'liczba sprzężona', 1, 1, (a) => mapV(a[0], (v) => fromC(cconj(cOf(v)), v)));

// ------------------------------------------------------------------------------------------------
// Liczby
// ------------------------------------------------------------------------------------------------

def('abs', CAT.num, 'abs(x)', 'wartość bezwzględna, a dla liczby zespolonej moduł (zachowuje jednostkę; dla macierzy każdy element)', 1, 1, (a) => mapV(a[0], (v) => ({ v: cabs(cOf(v)), d: v.d, p: v.p })));
def('sign', CAT.num, 'sign(x)', 'znak liczby: −1, 0 albo 1', 1, 1, (a) => mapV(a[0], (v) => scalar(Math.sign(sc(v).v))));
def('floor', CAT.num, 'floor(x)', 'największa liczba całkowita ≤ x (x bez jednostki)', 1, 1, (a) => mapV(a[0], (v) => scalar(Math.floor(dimless(v, 'floor')))));
def('ceil', CAT.num, 'ceil(x)', 'najmniejsza liczba całkowita ≥ x (x bez jednostki)', 1, 1, (a) => mapV(a[0], (v) => scalar(Math.ceil(dimless(v, 'ceil')))));
def('trunc', CAT.num, 'trunc(x)', 'część całkowita (odcięcie ułamka)', 1, 1, (a) => mapV(a[0], (v) => scalar(Math.trunc(dimless(v, 'trunc')))));
def('round', CAT.num, 'round(x) albo round(x, n)', 'zaokrąglenie do całkości albo do n miejsc po przecinku', 1, 2, (a) => {
  const n = a.length > 1 ? integer(a[1], 'round', -15) : 0;
  const k = Math.pow(10, n);
  return mapV(a[0], (v) => scalar(Math.round(dimless(v, 'round') * k + (dimless(v, 'round') < 0 ? -1e-9 : 1e-9)) / k));
});
def('mod', CAT.num, 'mod(x, y)', 'reszta z dzielenia x przez y (znak jak x); x i y w tej samej jednostce', 2, 2, (a) => {
  const x = sc(a[0]);
  const y = sc(a[1]);
  same(x, y, 'mod');
  if (y.v === 0) throw new MathError('Dzielenie przez zero');
  return { ...x, v: x.v % y.v };
});
def('combin', CAT.num, 'combin(n, k)', 'liczba kombinacji (symbol Newtona n po k)', 2, 2, (a) => {
  const n = integer(a[0], 'combin');
  const k = integer(a[1], 'combin');
  if (k > n) throw new MathError('combin wymaga k ≤ n');
  let r = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - i + 1)) / i;
  return scalar(checkNum(Math.round(r)));
});
def('permut', CAT.num, 'permut(n, k)', 'liczba wariacji bez powtórzeń (n!/(n−k)!)', 2, 2, (a) => {
  const n = integer(a[0], 'permut');
  const k = integer(a[1], 'permut');
  if (k > n) throw new MathError('permut wymaga k ≤ n');
  let r = 1;
  for (let i = 0; i < k; i++) r *= n - i;
  return scalar(checkNum(r));
});
const gcd2 = (x: number, y: number): number => (y === 0 ? Math.abs(x) : gcd2(y, x % y));
def('gcd', CAT.num, 'gcd(a, b, …)', 'największy wspólny dzielnik liczb całkowitych (dla jednego argumentu – ta liczba)', 1, 32, (a) => scalar(a.map((x) => integer(x, 'gcd')).reduce(gcd2, 0)));
def('lcm', CAT.num, 'lcm(a, b, …)', 'najmniejsza wspólna wielokrotność liczb całkowitych (dla jednego argumentu – ta liczba)', 1, 32, (a) =>
  scalar(
    a
      .map((x) => Math.abs(integer(x, 'lcm')))
      .reduce((p, q) => (p === 0 || q === 0 ? 0 : (p / gcd2(p, q)) * q), 1),
  ),
);

// ------------------------------------------------------------------------------------------------
// Statystyka i zbiory (argumenty: liczby i/lub macierze)
// ------------------------------------------------------------------------------------------------

def('max', CAT.stat, 'max(a, b, …)', 'największy element wszystkich argumentów (liczb i macierzy; wspólna jednostka)', 1, 64, (a) => flat(a, 'max').reduce((p, q) => (q.v > p.v ? q : p)));
def('min', CAT.stat, 'min(a, b, …)', 'najmniejszy element wszystkich argumentów', 1, 64, (a) => flat(a, 'min').reduce((p, q) => (q.v < p.v ? q : p)));
def('sum', CAT.stat, 'sum(a, b, …)', 'suma wszystkich elementów argumentów', 1, 64, (a) => {
  const f = flat(a, 'sum', true, true);
  return fromC([checkNum(f.reduce((s, e) => s + e.v, 0)), f.reduce((s, e) => s + (e.im ?? 0), 0)], f[0]);
});
def('prod', CAT.stat, 'prod(a, b, …)', 'iloczyn wszystkich elementów argumentów (liczby bez jednostki)', 1, 64, (a) => scalar(checkNum(flat(a, 'prod').reduce((s, e) => s * dimless(e, 'prod'), 1))));
def('mean', CAT.stat, 'mean(a, b, …)', 'średnia arytmetyczna wszystkich elementów', 1, 64, (a) => {
  const f = flat(a, 'mean', true, true);
  return fromC([checkNum(f.reduce((s, e) => s + e.v, 0) / f.length), f.reduce((s, e) => s + (e.im ?? 0), 0) / f.length], f[0]);
});
def('median', CAT.stat, 'median(a, b, …)', 'mediana wszystkich elementów', 1, 64, (a) => {
  const f = flat(a, 'median');
  const s = f.map((e) => e.v).sort((x, y) => x - y);
  const m = s.length >> 1;
  return { v: s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2, d: f[0].d, p: f[0].p };
});
function spread(name: string, sample: boolean, sq: boolean, doc: string): void {
  def(name, CAT.stat, `${name}(a, b, …)`, doc, 1, 64, (a) => {
    const f = flat(a, name);
    const n = f.length - (sample ? 1 : 0);
    if (n <= 0) throw new MathError(`Funkcja ${name} wymaga co najmniej dwóch elementów`);
    const mu = f.reduce((s, e) => s + e.v, 0) / f.length;
    const v = f.reduce((s, e) => s + (e.v - mu) * (e.v - mu), 0) / n;
    return sq ? { v, d: scaleDim(f[0].d, 2), p: scalePref(f[0].p, 2) } : { v: Math.sqrt(v), d: f[0].d, p: f[0].p };
  });
}
spread('stdev', false, false, 'odchylenie standardowe populacji (dzielenie przez n)');
spread('Stdev', true, false, 'odchylenie standardowe próbki (dzielenie przez n−1)');
spread('var', false, true, 'wariancja populacji (dzielenie przez n)');
spread('Var', true, true, 'wariancja próbki (dzielenie przez n−1)');

// ------------------------------------------------------------------------------------------------
// Macierze i wektory
// ------------------------------------------------------------------------------------------------

def('rows', CAT.mat, 'rows(A)', 'liczba wierszy macierzy', 1, 1, (a) => scalar(isMat(a[0]) ? a[0].r : 1));
def('cols', CAT.mat, 'cols(A)', 'liczba kolumn macierzy', 1, 1, (a) => scalar(isMat(a[0]) ? a[0].c : 1));
def('length', CAT.mat, 'length(v)', 'liczba elementów wektora', 1, 1, (a) => scalar(asVec(a[0], 'length').v.length));
def('last', CAT.mat, 'last(v)', 'indeks ostatniego elementu wektora (uwzględnia ORIGIN)', 1, 1, (a, x) => scalar(asVec(a[0], 'last').v.length - 1 + originOf(x.env)));
def('identity', CAT.mat, 'identity(n)', 'macierz jednostkowa n×n', 1, 1, (a) => {
  const n = integer(a[0], 'identity', 1);
  if (n * n > 100000) throw new MathError('Macierz jest za duża');
  return mkMat(n, n, Array.from({ length: n * n }, (_, i) => scalar(Math.floor(i / n) === i % n ? 1 : 0)));
});
def('diag', CAT.mat, 'diag(v)', 'macierz diagonalna z elementami wektora na przekątnej', 1, 1, (a) => {
  const v = asVec(a[0], 'diag');
  const n = v.v.length;
  const z = { v: 0, d: v.v[0].d, p: v.v[0].p };
  return mkMat(n, n, Array.from({ length: n * n }, (_, i) => (Math.floor(i / n) === i % n ? v.v[Math.floor(i / n)] : z)));
});
def('tr', CAT.mat, 'tr(A)', 'ślad macierzy kwadratowej (suma elementów przekątnej)', 1, 1, (a) => {
  const m = asMat(a[0], 'tr');
  if (m.r !== m.c) throw new MathError('Ślad wymaga macierzy kwadratowej');
  if (!m.v.every((e) => sameDim(e.d, m.v[0].d))) throw new MathError('Elementy macierzy w funkcji tr muszą mieć tę samą jednostkę');
  let re = 0;
  let im = 0;
  for (let i = 0; i < m.r; i++) {
    re += m.v[i * m.c + i].v;
    im += m.v[i * m.c + i].im ?? 0;
  }
  return fromC([re, im], m.v[0]);
});
def('stack', CAT.mat, 'stack(A, B, …)', 'łączy macierze jedna pod drugą (ta sama liczba kolumn)', 2, 32, (a) => {
  const ms = a.map((x) => asMat1(x, 'stack'));
  if (!ms.every((m) => m.c === ms[0].c)) throw new MathError('stack wymaga tej samej liczby kolumn');
  return mkMat(
    ms.reduce((s, m) => s + m.r, 0),
    ms[0].c,
    ms.flatMap((m) => m.v),
  );
});
def('augment', CAT.mat, 'augment(A, B, …)', 'łączy macierze obok siebie (ta sama liczba wierszy)', 2, 32, (a) => {
  const ms = a.map((x) => asMat1(x, 'augment'));
  if (!ms.every((m) => m.r === ms[0].r)) throw new MathError('augment wymaga tej samej liczby wierszy');
  const c = ms.reduce((s, m) => s + m.c, 0);
  const out: Val[] = [];
  for (let i = 0; i < ms[0].r; i++) for (const m of ms) for (let j = 0; j < m.c; j++) out.push(m.v[i * m.c + j]);
  return mkMat(ms[0].r, c, out);
});
def('submatrix', CAT.mat, 'submatrix(A, ir, jr, ic, jc)', 'fragment macierzy: wiersze ir…jr i kolumny ic…jc (numeracja od ORIGIN)', 5, 5, (a, x) => {
  const m = asMat1(a[0], 'submatrix');
  const [ir, jr, ic, jc] = a.slice(1).map((q) => toIndex(q, x.env));
  if (ir > jr || ic > jc) throw new MathError('submatrix: pierwszy indeks nie może być większy od drugiego');
  if (jr >= m.r || jc >= m.c) throw new MathError('Indeks poza zakresem');
  const out: Val[] = [];
  for (let i = ir; i <= jr; i++) for (let j = ic; j <= jc; j++) out.push(m.v[i * m.c + j]);
  return out.length === 1 ? out[0] : mkMat(jr - ir + 1, jc - ic + 1, out);
});
def('sort', CAT.mat, 'sort(v)', 'wektor posortowany rosnąco', 1, 1, (a) => {
  const v = asVec(a[0], 'sort');
  plain(v, 'sort');
  return mkMat(v.r, v.c, v.v.slice().sort((p, q) => p.v - q.v));
});
def('reverse', CAT.mat, 'reverse(A)', 'odwraca kolejność elementów wektora (dla macierzy: kolejność wierszy)', 1, 1, (a) => {
  const m = asMat(a[0], 'reverse');
  if (m.c === 1 || m.r === 1) return mkMat(m.r, m.c, m.v.slice().reverse());
  const out: Val[] = [];
  for (let i = m.r - 1; i >= 0; i--) for (let j = 0; j < m.c; j++) out.push(m.v[i * m.c + j]);
  return mkMat(m.r, m.c, out);
});
def('csort', CAT.mat, 'csort(A, n)', 'sortuje wiersze macierzy rosnąco według kolumny n', 2, 2, (a, x) => {
  const m = asMat(a[0], 'csort');
  const k = toIndex(a[1], x.env);
  if (k >= m.c) throw new MathError('Indeks poza zakresem');
  const rowsIdx = Array.from({ length: m.r }, (_, i) => i).sort((p, q) => m.v[p * m.c + k].v - m.v[q * m.c + k].v);
  return mkMat(
    m.r,
    m.c,
    rowsIdx.flatMap((i) => m.v.slice(i * m.c, i * m.c + m.c)),
  );
});
def('rsort', CAT.mat, 'rsort(A, n)', 'sortuje kolumny macierzy rosnąco według wiersza n', 2, 2, (a, x) => {
  const m = asMat(a[0], 'rsort');
  const k = toIndex(a[1], x.env);
  if (k >= m.r) throw new MathError('Indeks poza zakresem');
  const colsIdx = Array.from({ length: m.c }, (_, j) => j).sort((p, q) => m.v[k * m.c + p].v - m.v[k * m.c + q].v);
  const out: Val[] = [];
  for (let i = 0; i < m.r; i++) for (const j of colsIdx) out.push(m.v[i * m.c + j]);
  return mkMat(m.r, m.c, out);
});
def('cross', CAT.mat, 'cross(u, v)', 'iloczyn wektorowy dwóch wektorów trójelementowych', 2, 2, (a) => {
  const u = asVec(a[0], 'cross');
  const w = asVec(a[1], 'cross');
  if (u.v.length !== 3 || w.v.length !== 3) throw new MathError('cross wymaga wektorów o trzech elementach');
  const r = (i: number, j: number): Val => binOp('-', binOp('*', u.v[i], w.v[j]), binOp('*', u.v[j], w.v[i])) as Val;
  const out = [r(1, 2), r(2, 0), r(0, 1)];
  return mkMat(u.r === 1 && w.r === 1 ? 1 : 3, u.r === 1 && w.r === 1 ? 3 : 1, out);
});
const norm = (name: string, doc: string, f: (a: number[], m: Mat) => number): void =>
  def(name, CAT.mat, `${name}(A)`, doc, 1, 1, (a) => {
    const m = asMat1(a[0], name);
    const { a: nums, d } = plain(m, name);
    return { v: checkNum(f(nums, m)), d: d.d, p: d.p };
  });
def('norme', CAT.mat, 'norme(A)', 'norma euklidesowa (Frobeniusa): pierwiastek z sumy kwadratów modułów elementów', 1, 1, (a) => {
  const m = asMat1(a[0], 'norme');
  if (!m.v.every((e) => sameDim(e.d, m.v[0].d))) throw new MathError('Elementy macierzy w funkcji norme muszą mieć tę samą jednostkę');
  return { v: checkNum(Math.sqrt(m.v.reduce((s, e) => s + e.v * e.v + (e.im ?? 0) ** 2, 0))), d: m.v[0].d, p: m.v[0].p };
});
norm('norm1', 'norma 1: największa suma modułów w kolumnie', (n, m) => Math.max(...Array.from({ length: m.c }, (_, j) => Array.from({ length: m.r }, (_, i) => Math.abs(n[i * m.c + j])).reduce((s, x) => s + x, 0))));
norm('normi', 'norma nieskończoność: największa suma modułów w wierszu', (n, m) => Math.max(...Array.from({ length: m.r }, (_, i) => Array.from({ length: m.c }, (_, j) => Math.abs(n[i * m.c + j])).reduce((s, x) => s + x, 0))));

/** Eliminacja Gaussa–Jordana na liczbach: zwraca postać schodkową zredukowaną i rząd. */
function rrefNums(a0: number[], r: number, c: number): { a: number[]; rank: number } {
  const a = a0.slice();
  const amax = Math.max(...a.map(Math.abs), 1e-300);
  let rank = 0;
  for (let col = 0; col < c && rank < r; col++) {
    let piv = rank;
    for (let i = rank + 1; i < r; i++) if (Math.abs(a[i * c + col]) > Math.abs(a[piv * c + col])) piv = i;
    if (Math.abs(a[piv * c + col]) < 1e-11 * amax) {
      for (let i = rank; i < r; i++) a[i * c + col] = 0;
      continue;
    }
    for (let j = 0; j < c; j++) [a[rank * c + j], a[piv * c + j]] = [a[piv * c + j], a[rank * c + j]];
    const d = a[rank * c + col];
    for (let j = 0; j < c; j++) a[rank * c + j] /= d;
    for (let i = 0; i < r; i++) {
      if (i === rank) continue;
      const f = a[i * c + col];
      if (f !== 0) for (let j = 0; j < c; j++) a[i * c + j] -= f * a[rank * c + j];
    }
    rank++;
  }
  return { a, rank };
}
def('rank', CAT.mat, 'rank(A)', 'rząd macierzy', 1, 1, (a) => {
  const m = asMat1(a[0], 'rank');
  return scalar(rrefNums(plain(m, 'rank').a, m.r, m.c).rank);
});
def('rref', CAT.mat, 'rref(A)', 'postać schodkowa zredukowana (eliminacja Gaussa–Jordana); wynik bez jednostki', 1, 1, (a) => {
  const m = asMat1(a[0], 'rref');
  return mkMat(m.r, m.c, rrefNums(plain(m, 'rref').a, m.r, m.c).a.map((x) => scalar(Math.abs(x) < 1e-12 ? 0 : x)));
});

/** Wartości i wektory własne macierzy symetrycznej (metoda Jacobiego); wartości malejąco. */
function jacobi(a0: number[], n: number): { vals: number[]; vecs: number[] } {
  const amax = Math.max(...a0.map(Math.abs), 1e-300);
  const a = a0.slice();
  const v: number[] = Array.from({ length: n * n }, (_, i): number => (Math.floor(i / n) === i % n ? 1 : 0));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i * n + j] * a[i * n + j];
    if (off < 1e-26 * amax * amax) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p * n + q]) < 1e-300) continue;
        const th = (a[q * n + q] - a[p * n + p]) / (2 * a[p * n + q]);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k * n + p];
          const akq = a[k * n + q];
          a[k * n + p] = c * akp - s * akq;
          a[k * n + q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p * n + k];
          const aqk = a[q * n + k];
          a[p * n + k] = c * apk - s * aqk;
          a[q * n + k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k * n + p];
          const vkq = v[k * n + q];
          v[k * n + p] = c * vkp - s * vkq;
          v[k * n + q] = s * vkp + c * vkq;
        }
      }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => a[q * n + q] - a[p * n + p]);
  return { vals: order.map((i) => a[i * n + i]), vecs: Array.from({ length: n * n }, (_, k) => v[Math.floor(k / n) * n + order[k % n]]) };
}

const cmulM = (A: C[][], B: C[][], m: number): C[][] =>
  Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j): C => {
      let re = 0;
      let im = 0;
      for (let k = 0; k < m; k++) {
        re += A[i][k][0] * B[k][j][0] - A[i][k][1] * B[k][j][1];
        im += A[i][k][0] * B[k][j][1] + A[i][k][1] * B[k][j][0];
      }
      return [re, im];
    }),
  );

/** Rozkład QR (Householder) macierzy zespolonej m×m. */
function qrC(B: C[][], m: number): { Q: C[][]; R: C[][] } {
  const R = B.map((r) => r.map((x): C => [x[0], x[1]]));
  let Q: C[][] = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j): C => [i === j ? 1 : 0, 0]));
  for (let k = 0; k < m - 1; k++) {
    let nx = 0;
    for (let i = k; i < m; i++) nx += R[i][k][0] ** 2 + R[i][k][1] ** 2;
    nx = Math.sqrt(nx);
    if (nx === 0) continue;
    const x0 = R[k][k];
    const ax = Math.hypot(x0[0], x0[1]);
    const ph: C = ax === 0 ? [1, 0] : [x0[0] / ax, x0[1] / ax];
    const alpha: C = [-ph[0] * nx, -ph[1] * nx];
    const v: C[] = [];
    for (let i = k; i < m; i++) v.push(i === k ? [R[i][k][0] - alpha[0], R[i][k][1] - alpha[1]] : [R[i][k][0], R[i][k][1]]);
    const nv = Math.sqrt(v.reduce((s, z) => s + z[0] ** 2 + z[1] ** 2, 0));
    if (nv === 0) continue;
    for (const z of v) {
      z[0] /= nv;
      z[1] /= nv;
    }
    // R := (I − 2vv*)R   (na wierszach k..m−1)
    for (let j = 0; j < m; j++) {
      let sr = 0;
      let si = 0;
      for (let i = k; i < m; i++) {
        const z = v[i - k];
        sr += z[0] * R[i][j][0] + z[1] * R[i][j][1];
        si += z[0] * R[i][j][1] - z[1] * R[i][j][0];
      }
      for (let i = k; i < m; i++) {
        const z = v[i - k];
        R[i][j][0] -= 2 * (z[0] * sr - z[1] * si);
        R[i][j][1] -= 2 * (z[0] * si + z[1] * sr);
      }
    }
    // Q := Q(I − 2vv*)   (na kolumnach k..m−1)
    for (let i = 0; i < m; i++) {
      let sr = 0;
      let si = 0;
      for (let j = k; j < m; j++) {
        const z = v[j - k];
        sr += Q[i][j][0] * z[0] - Q[i][j][1] * z[1];
        si += Q[i][j][0] * z[1] + Q[i][j][1] * z[0];
      }
      for (let j = k; j < m; j++) {
        const z = v[j - k];
        Q[i][j][0] -= 2 * (sr * z[0] + si * z[1]);
        Q[i][j][1] -= 2 * (si * z[0] - sr * z[1]);
      }
    }
  }
  Q = Q.map((r) => r.map((x): C => [x[0], x[1]]));
  return { Q, R };
}

/** Wartości własne macierzy zespolonej (iteracja QR z przesunięciem Wilkinsona i deflacją). */
function eigC(A0: C[][], n: number): C[] {
  let A = A0.map((r) => r.map((x): C => [x[0], x[1]]));
  const out: C[] = new Array(n);
  let hi = n - 1;
  let it = 0;
  const scale = Math.max(1e-300, ...A.flat().map((z) => Math.hypot(z[0], z[1])));
  while (hi >= 0) {
    if (hi === 0) {
      out[0] = A[0][0];
      break;
    }
    let off = 0;
    for (let j = 0; j < hi; j++) off += Math.hypot(A[hi][j][0], A[hi][j][1]);
    if (off < 1e-14 * scale) {
      out[hi] = A[hi][hi];
      hi--;
      A = A.slice(0, hi + 1).map((r) => r.slice(0, hi + 1));
      it = 0;
      continue;
    }
    if (++it > 2000) throw new MathError('Nie udało się obliczyć wartości własnych');
    const m = hi + 1;
    // przesunięcie Wilkinsona z podmacierzy 2×2 w prawym dolnym rogu
    const a = A[m - 2][m - 2];
    const b = A[m - 2][m - 1];
    const c = A[m - 1][m - 2];
    const d = A[m - 1][m - 1];
    const tr2: C = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
    const df: C = [(a[0] - d[0]) / 2, (a[1] - d[1]) / 2];
    const disc = csqrt([df[0] * df[0] - df[1] * df[1] + (b[0] * c[0] - b[1] * c[1]), 2 * df[0] * df[1] + (b[0] * c[1] + b[1] * c[0])]);
    const l1: C = [tr2[0] + disc[0], tr2[1] + disc[1]];
    const l2: C = [tr2[0] - disc[0], tr2[1] - disc[1]];
    let mu = Math.hypot(l1[0] - d[0], l1[1] - d[1]) < Math.hypot(l2[0] - d[0], l2[1] - d[1]) ? l1 : l2;
    if (it % 11 === 10) mu = [mu[0] + scale * 0.37, mu[1] + scale * 0.21];
    const B = A.map((r, i) => r.map((x, j): C => (i === j ? [x[0] - mu[0], x[1] - mu[1]] : x)));
    const { Q, R } = qrC(B, m);
    A = cmulM(R, Q, m).map((r, i) => r.map((x, j): C => (i === j ? [x[0] + mu[0], x[1] + mu[1]] : x)));
  }
  return out;
}

/** Rozwiązanie układu M·x = b (zespolone, eliminacja Gaussa z wyborem elementu głównego). */
function solveC(M: C[][], b: C[], n: number): C[] {
  const A = M.map((r, i) => [...r.map((x): C => [x[0], x[1]]), [b[i][0], b[i][1]] as C]);
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (cabs(A[i][k]) > cabs(A[p][k])) p = i;
    [A[k], A[p]] = [A[p], A[k]];
    if (cabs(A[k][k]) < 1e-300) A[k][k] = [1e-300, 0];
    for (let i = k + 1; i < n; i++) {
      const f = cdiv(A[i][k], A[k][k]);
      for (let j = k; j <= n; j++) {
        const t = [f[0] * A[k][j][0] - f[1] * A[k][j][1], f[0] * A[k][j][1] + f[1] * A[k][j][0]];
        A[i][j] = [A[i][j][0] - t[0], A[i][j][1] - t[1]];
      }
    }
  }
  const x: C[] = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let r = A[i][n];
    for (let j = i + 1; j < n; j++) r = [r[0] - (A[i][j][0] * x[j][0] - A[i][j][1] * x[j][1]), r[1] - (A[i][j][0] * x[j][1] + A[i][j][1] * x[j][0])];
    x[i] = cdiv(r, A[i][i]);
  }
  return x;
}

/** Wartości i wektory własne dowolnej macierzy kwadratowej (rzeczywistej lub zespolonej). Wartości malejąco (wg części rzeczywistej, potem urojonej). */
function eigen(m: Mat, name: string): { vals: C[]; vecs: C[][]; n: number; d: Val } {
  if (m.r !== m.c) throw new MathError(`${name} wymaga macierzy kwadratowej`);
  if (m.v.some((e) => e.nest)) throw new MathError(NESTERR);
  if (!m.v.every((e) => sameDim(e.d, m.v[0].d))) throw new MathError(`Elementy macierzy w funkcji ${name} muszą mieć tę samą jednostkę`);
  const n = m.r;
  const A: C[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j): C => cOf(m.v[i * n + j])));
  const d = m.v[0];
  const real = m.v.every((e) => !e.im);
  const amax = Math.max(...A.flat().map((z) => cabs(z)), 1e-300);
  let sym = real;
  for (let i = 0; i < n && sym; i++) for (let j = i + 1; j < n; j++) if (Math.abs(A[i][j][0] - A[j][i][0]) > 1e-9 * amax) sym = false;
  const fixPhase = (x: C[], largest = false): C[] => {
    let k = x.findIndex((z) => cabs(z) > 1e-9);
    if (largest) for (let i = 0; i < x.length; i++) if (cabs(x[i]) > cabs(x[k]) * (1 + 1e-9)) k = i;
    if (k < 0) return x;
    const ph = cabs(x[k]);
    const f: C = [x[k][0] / ph, -x[k][1] / ph];
    return x.map((z): C => {
      const w: C = [z[0] * f[0] - z[1] * f[1], z[0] * f[1] + z[1] * f[0]];
      return [Math.abs(w[0]) < 1e-14 ? 0 : w[0], Math.abs(w[1]) < 1e-14 ? 0 : w[1]];
    });
  };
  if (sym) {
    const r = jacobi(A.flat().map((z) => z[0]), n);
    const vecs = Array.from({ length: n }, (_, c) => fixPhase(Array.from({ length: n }, (_, k): C => [r.vecs[k * n + c], 0])));
    return { vals: r.vals.map((x): C => [x, 0]), vecs, n, d };
  }
  const raw = eigC(A, n).map((z): C => [Math.abs(z[0]) < 1e-12 * amax ? 0 : z[0], Math.abs(z[1]) < 1e-9 * (amax + Math.abs(z[0])) ? 0 : z[1]]);
  const vals = raw.sort((p, q) => q[0] - p[0] || q[1] - p[1]);
  const vecs: C[][] = [];
  for (let c = 0; c < n; c++) {
    const lam = vals[c];
    const delta = 1e-10 * amax;
    const M = A.map((r, i) => r.map((x, j): C => (i === j ? [x[0] - lam[0] - delta, x[1] - lam[1]] : x)));
    const prev = vecs.filter((_, k) => cabs([vals[k][0] - lam[0], vals[k][1] - lam[1]]) < 1e-6 * (amax + 1));
    let x: C[] = Array.from({ length: n }, (_, k): C => [1 + 0.37 * ((k + prev.length * 3) % 5) + 0.1 * k, 0.05 * ((k * 7 + prev.length) % 3)]);
    for (let r = 0; r < 4; r++) {
      x = solveC(M, x, n);
      for (const q of prev) {
        let pr = 0;
        let pi = 0;
        for (let k = 0; k < n; k++) {
          pr += q[k][0] * x[k][0] + q[k][1] * x[k][1];
          pi += q[k][0] * x[k][1] - q[k][1] * x[k][0];
        }
        for (let k = 0; k < n; k++) x[k] = [x[k][0] - (pr * q[k][0] - pi * q[k][1]), x[k][1] - (pr * q[k][1] + pi * q[k][0])];
      }
      const nx = Math.sqrt(x.reduce((s, z) => s + z[0] ** 2 + z[1] ** 2, 0)) || 1;
      x = x.map((z): C => [z[0] / nx, z[1] / nx]);
    }
    vecs.push(fixPhase(x, lam[1] !== 0));
  }
  return { vals, vecs, n, d };
}
def('eigenvals', CAT.alg, 'eigenvals(A)', 'wartości własne macierzy kwadratowej, także niesymetrycznej i zespolonej (wektor, malejąco wg części rzeczywistej)', 1, 1, (a) => {
  const r = eigen(asMat1(a[0], 'eigenvals'), 'eigenvals');
  return mkMat(
    r.n,
    1,
    r.vals.map((z) => fromC(z, r.d)),
  );
});
def('eigenvecs', CAT.alg, 'eigenvecs(A)', 'wektory własne macierzy kwadratowej (kolumny długości 1; pierwsza niezerowa składowa dodatnia; kolejność jak w eigenvals)', 1, 1, (a) => {
  const r = eigen(asMat1(a[0], 'eigenvecs'), 'eigenvecs');
  const out: Val[] = [];
  for (let i = 0; i < r.n; i++) for (let j = 0; j < r.n; j++) out.push(fromC(r.vecs[j][i], { d: NODIM, p: {} }));
  return mkMat(r.n, r.n, out);
});
def('linterp', CAT.alg, 'linterp(vx, vy, x)', 'interpolacja liniowa punktów (vx rosnące, vy); poza zakresem – ekstrapolacja z krańcowego odcinka', 3, 3, (a) => {
  const vx = asVec(a[0], 'linterp');
  const vy = asVec(a[1], 'linterp');
  if (vx.v.length !== vy.v.length || vx.v.length < 2) throw new MathError('linterp wymaga dwóch wektorów tej samej długości (co najmniej 2)');
  plain(vx, 'linterp');
  plain(vy, 'linterp');
  const n = vx.v.length;
  for (let i = 1; i < n; i++) if (vx.v[i].v <= vx.v[i - 1].v) throw new MathError('Wartości vx muszą rosnąć');
  return mapV(a[2], (xv) => {
    const x = sc(xv);
    same(x, vx.v[0], 'linterp');
    let k = 1;
    while (k < n - 1 && x.v > vx.v[k].v) k++;
    const t = (x.v - vx.v[k - 1].v) / (vx.v[k].v - vx.v[k - 1].v);
    return { v: vy.v[k - 1].v + t * (vy.v[k].v - vy.v[k - 1].v), d: vy.v[0].d, p: vy.v[0].p };
  });
});

// ------------------------------------------------------------------------------------------------
// Równania: lsolve, polyroots, root
// ------------------------------------------------------------------------------------------------

def('lsolve', CAT.alg, 'lsolve(M, v)', 'rozwiązanie układu równań liniowych M·x = v (jednostki są uwzględniane)', 2, 2, (a) => {
  const m = asMat(a[0], 'lsolve');
  const v = asMat(a[1], 'lsolve');
  if (m.r !== m.c) throw new MathError('lsolve wymaga macierzy kwadratowej');
  if (v.c !== 1 || v.r !== m.r) throw new MathError('lsolve: wektor prawych stron musi mieć tyle wierszy, co macierz');
  return binOp('*', invert(m), v);
});

def('polyroots', CAT.alg, 'polyroots(v)', 'wszystkie pierwiastki wielomianu v₀ + v₁x + v₂x² + … (także zespolone; współczynniki od wyrazu wolnego, bez jednostek); wynik: wektor', 1, 1, (a) => {
  const v = asVec(a[0], 'polyroots');
  const c = v.v.map((e) => dimless(e, 'polyroots'));
  while (c.length && c[c.length - 1] === 0) c.pop();
  const n = c.length - 1;
  if (n < 1) throw new MathError('polyroots wymaga wielomianu stopnia co najmniej 1');
  // Durand–Kerner na liczbach zespolonych
  const lead = c[n];
  const co = c.map((x) => x / lead);
  const bound = 1 + Math.max(...co.slice(0, n).map(Math.abs));
  const re = Array.from({ length: n }, (_, k) => bound * 0.7 * Math.cos((2 * Math.PI * k) / n + 0.4));
  const im = Array.from({ length: n }, (_, k) => bound * 0.7 * Math.sin((2 * Math.PI * k) / n + 0.4));
  for (let it = 0; it < 2000; it++) {
    let delta = 0;
    for (let k = 0; k < n; k++) {
      let pr = 1;
      let pi = 0;
      for (let j = n - 1; j >= 0; j--) {
        const t = pr * re[k] - pi * im[k] + co[j];
        pi = pr * im[k] + pi * re[k];
        pr = t;
      }
      let dr = 1;
      let di = 0;
      for (let j = 0; j < n; j++) {
        if (j === k) continue;
        const xr = re[k] - re[j];
        const xi = im[k] - im[j];
        const t = dr * xr - di * xi;
        di = dr * xi + di * xr;
        dr = t;
      }
      const den = dr * dr + di * di || 1e-300;
      const qr = (pr * dr + pi * di) / den;
      const qi = (pi * dr - pr * di) / den;
      re[k] -= qr;
      im[k] -= qi;
      delta = Math.max(delta, Math.hypot(qr, qi));
    }
    if (delta < 1e-14 * bound) break;
  }
  const roots = re
    .map((x, k): C => {
      const y = im[k];
      const tx = Math.abs(x) < 1e-12 * bound ? 0 : x;
      const ty = Math.abs(y) < 1e-9 * (1 + Math.abs(x)) ? 0 : y;
      return [tx, ty];
    })
    .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return mkMat(
    n,
    1,
    roots.map((z) => fromC(z, { d: NODIM, p: {} })),
  );
});

/** Czy wyrażenie używa nazwy (do rozróżnienia root(f(x), x) od root(z, n)). */
function usesName(a: Ast, name: string): boolean {
  switch (a.k) {
    case 'id':
      return a.name === name;
    case 'num':
      return false;
    case 'neg':
    case 'not':
    case 'det':
    case 'tr':
    case 'fact':
      return usesName(a.a, name);
    case 'cmp':
      return a.args.some((q) => usesName(q, name));
    case 'prog': {
      let found = false;
      walkStmts(a.stmts, (q) => {
        found = found || usesName(q, name);
      });
      return found;
    }
    case 'sqrt':
      return usesName(a.a, name) || (!!a.n && usesName(a.n, name));
    case 'pow':
    case 'bin':
    case 'lgc':
      return usesName(a.a, name) || usesName(a.b, name);
    case 'mat':
      return a.cells.some((c) => usesName(c, name));
    case 'idx':
      return usesName(a.a, name) || a.idx.some((q) => usesName(q, name));
    case 'range':
      return usesName(a.a, name) || (!!a.b && usesName(a.b, name)) || usesName(a.c, name);
    case 'call':
      return a.args.some((q) => usesName(q, name));
  }
}

/** Brent: pierwiastek f na przedziale [a, b] ze zmianą znaku. */
function brent(f: (x: number) => number, a: number, b: number, fa: number, fb: number): number {
  let c = a;
  let fc = fa;
  let d = b - a;
  let e = d;
  for (let it = 0; it < 300; it++) {
    if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) {
      c = a;
      fc = fa;
      d = e = b - a;
    }
    if (Math.abs(fc) < Math.abs(fb)) {
      a = b;
      b = c;
      c = a;
      fa = fb;
      fb = fc;
      fc = fa;
    }
    const tol = 2e-16 * Math.abs(b) + 1e-14;
    const m = 0.5 * (c - b);
    if (Math.abs(m) <= tol || fb === 0) return b;
    if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
      let p: number;
      let q: number;
      const s = fb / fa;
      if (a === c) {
        p = 2 * m * s;
        q = 1 - s;
      } else {
        const qq = fa / fc;
        const r = fb / fc;
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q;
      p = Math.abs(p);
      if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) {
        e = d;
        d = p / q;
      } else d = e = m;
    } else d = e = m;
    a = b;
    fa = fb;
    b += Math.abs(d) > tol ? d : m > 0 ? tol : -tol;
    fb = f(b);
  }
  return b;
}

defLazy('root', CAT.alg, 'root(f(x), x) · root(f(x), x, a, b) · root(z, n)', 'pierwiastek równania f(x) = 0: z wartości początkowej zmiennej x (root(f(x), x)) albo w przedziale [a, b] (root(f(x), x, a, b)); root(z, n) to pierwiastek n-tego stopnia z z', 2, 4, (args, x) => {
  const { env } = x;
  const name = args[1].k === 'id' ? args[1].name : null;
  if (args.length === 2 && !(name && usesName(args[0], name))) return evalAst({ k: 'sqrt', a: args[0], n: args[1] }, env);
  if (!name || (args.length !== 2 && args.length !== 4)) throw new MathError('Składnia: root(f(x), x), root(f(x), x, a, b) albo root(z, n)', x.ids);
  const saved = env.get(name);
  const hadVar = saved !== undefined;
  let unit: Val = scalar(0);
  const f = (t: number): number => {
    env.set(name, { v: t, d: unit.d, p: unit.p });
    const r = sc(evalAst(args[0], env));
    return checkNum(r.v);
  };
  try {
    let lo: number;
    let hi: number;
    if (args.length === 4) {
      const a = sc(evalAst(args[2], env));
      const b = sc(evalAst(args[3], env));
      same(a, b, 'root');
      unit = a;
      lo = a.v;
      hi = b.v;
      if (lo > hi) [lo, hi] = [hi, lo];
    } else {
      if (!saved || isMat(saved)) throw new MathError(`Nadaj zmiennej ${name} wartość początkową (np. ${name} := 1) przed użyciem root(f(${name}), ${name})`, x.ids);
      unit = saved;
      let x0 = saved.v;
      let fx = f(x0);
      // Newton z pochodną liczoną numerycznie
      let ok = false;
      for (let it = 0; it < 100 && !ok; it++) {
        if (fx === 0) {
          ok = true;
          break;
        }
        const h = 1e-7 * Math.max(1, Math.abs(x0));
        const df = (f(x0 + h) - f(x0 - h)) / (2 * h);
        if (!Number.isFinite(df) || df === 0) break;
        const x1 = x0 - fx / df;
        const f1v = f(x1);
        if (Math.abs(x1 - x0) < 1e-13 * (1 + Math.abs(x1)) && Math.abs(f1v) <= Math.abs(fx)) {
          x0 = x1;
          fx = f1v;
          ok = true;
          break;
        }
        x0 = x1;
        fx = f1v;
      }
      if (ok && Math.abs(fx) < 1e-6 * (1 + Math.abs(f(saved.v)))) return { v: x0, d: unit.d, p: unit.p };
      // Newton zawiódł: szukamy zmiany znaku wokół wartości początkowej, rozszerzając przedział
      lo = hi = NaN;
      const x00 = saved.v;
      for (let w = Math.max(1, Math.abs(x00)) / 8; w < 1e9 && Number.isNaN(lo); w *= 2) {
        let prev = f(x00 - w);
        for (let k = 1; k <= 200; k++) {
          const xs = x00 - w + (2 * w * k) / 200;
          const cur = f(xs);
          if (prev === 0 || (prev < 0) !== (cur < 0)) {
            lo = xs - (2 * w) / 200;
            hi = xs;
            break;
          }
          prev = cur;
        }
      }
      if (Number.isNaN(lo)) throw new MathError('Nie znaleziono pierwiastka (zmień wartość początkową)', x.ids);
    }
    let flo = f(lo);
    let fhi = f(hi);
    if ((flo < 0) === (fhi < 0) && flo !== 0 && fhi !== 0) {
      // brak zmiany znaku na końcach: szukamy jej wewnątrz przedziału
      const N = 400;
      let found = false;
      let prevX = lo;
      let prevF = flo;
      for (let k = 1; k <= N && !found; k++) {
        const xs = lo + ((hi - lo) * k) / N;
        const fs = f(xs);
        if (fs === 0 || (prevF < 0) !== (fs < 0)) {
          lo = prevX;
          hi = xs;
          flo = prevF;
          fhi = fs;
          found = true;
        }
        prevX = xs;
        prevF = fs;
      }
      if (!found) throw new MathError('Nie znaleziono pierwiastka w podanym przedziale', x.ids);
    }
    const r = flo === 0 ? lo : fhi === 0 ? hi : brent(f, lo, hi, flo, fhi);
    return { v: r, d: unit.d, p: unit.p };
  } finally {
    if (hadVar) env.set(name, saved!);
    else env.delete(name);
  }
});

export const CATEGORY_ORDER = [CAT.trig, CAT.hyp, CAT.exp, CAT.num, CAT.cx, CAT.stat, CAT.mat, CAT.alg];
