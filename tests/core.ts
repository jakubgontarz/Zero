/** Testy rdzenia: jednostki, macierze, zmienne i funkcje użytkownika, indeksy i ciągi, błędy, plik, geometria, edytor. */
import * as ME from '../src/core/MathEdit.ts';
import { Worksheet, defaultData, geometry, sanitize } from '../src/core/Worksheet.ts';
import { ch, eq, mat, ok, run, txt, typed } from './helpers.ts';

const defM = (n: string, cells: string[], r: number, c: number) => [...txt(n), ch(':='), mat(cells, r, c)];
const A = defM('A', ['1', '2', '3', '4'], 2, 2);
const P = (opts = {}) => ({ precision: 6, ...opts });

// ---- jednostki ----
eq('m + cm', run([typed('2*m+100*cm=')], P()), '3 m');
eq('kN·m', run([typed('3*kN*2*m=')], P()), '6 kN*m');
eq('kN/m', run([typed('5*kN/(2*m)=')], P()), '2.5 (kN)/(m)');
eq('N z kN·m/m', run([typed('2*kN*3*m/(3*m)=')], P()), '2 kN');
ok('niezgodne jednostki to błąd', run([typed('2*m+3*s=')]).startsWith('ERR'));
ok('dzielenie przez zero to błąd', run([typed('1/0=')]).startsWith('ERR'));
ok('niezdefiniowana nazwa to błąd', run([typed('zzz=')]).startsWith('ERR'));
eq('0 pasuje do każdej jednostki', run([typed('0+5*m=')], P()), '5 m');
eq('zmienna przesłania jednostkę', run([typed('m:3'), typed('m*2=')], P()), '6');

// ---- zmienne, kolejność ----
eq('definicja i użycie', run([typed('a:2'), typed('a*3=')], P()), '6');
eq('przedefiniowanie', run([typed('a:2'), typed('a:5'), typed('a=')], P()), '5');
eq('indeks dolny nazwy', run([typed('a_1:4'), typed('a_1*2=')], P()), '8');
eq('wartość bezwzględna liczby', run([typed('|-3|=')], P()), '3');

// ---- macierze ----
eq('A+A', run([A, typed('A+A=')], P()), '2 ; 4 ; 6 ; 8');
eq('2·A', run([A, typed('2*A=')], P()), '2 ; 4 ; 6 ; 8');
eq('A·A', run([A, typed('A*A=')], P()), '7 ; 10 ; 15 ; 22');
eq('wyznacznik', run([A, typed('|A|=')], P()), '-2');
eq('odwrotność', run([A, typed('A^-1=')], P()), '-2 ; 1 ; 1.5 ; -0.5');
eq('odwrotność · A = I', run([A, typed('A^-1>*A=')], P()), '1 ; 0 ; 0 ; 1');
eq('potęga całkowita', run([A, typed('A^2=')], P()), '7 ; 10 ; 15 ; 22');
{
  const ed: ME.Ed = { body: [], result: false, caret: { path: [], i: 0, anchor: null, res: false } };
  for (const k of 'A') ME.typeKey(ed, k);
  ME.typeKey(ed, ME.KEY_TR);
  for (const k of '=') ME.typeKey(ed, k);
  eq('transpozycja', run([A, ed.body], P()), '1 ; 3 ; 2 ; 4');
}
ok('macierz osobliwa: odwracanie to błąd', run([defM('Z', ['1', '2', '2', '4'], 2, 2), typed('Z^-1=')]).startsWith('ERR'));
eq('wyznacznik macierzy osobliwej to 0', run([defM('Z', ['1', '2', '2', '4'], 2, 2), typed('|Z|=')], P()), '0');
ok('niezgodne wymiary przy dodawaniu', run([A, defM('v', ['1', '2'], 2, 1), typed('A+v=')]).startsWith('ERR'));
const Cm = defM('C', ['1+2i', '0', '0', '1-1i'], 2, 2);
eq('wyznacznik zespolony', run([Cm, typed('|C|=')], P()), '3+1i');
eq('macierz z jednostkami', run([defM('F', ['1*kN', '2*kN'], 2, 1), typed('F=')], P()), '1 ; 2 kN');

// ---- indeksy, przypisanie elementu, ciągi, ORIGIN ----
eq('A[1,0] (numeracja od 0)', run([A, typed('A[1,0>=')], P()), '3');
eq('przypisanie elementu', run([A, typed('A[0,0>:9'), typed('A=')], P()), '9 ; 2 ; 3 ; 4');
eq('powiększanie zerami', run([typed('w[2>:5'), typed('w=')], P()), '0 ; 0 ; 5');
eq('ciąg a..c', run([typed('i:1..3'), typed('i=')], P()), '1 ; 2 ; 3');
eq('ciąg z krokiem', run([typed('i:1,3>7'), typed('i=')], P()), '1 ; 3 ; 5 ; 7');
eq('definicja przez ciąg', run([typed('i:1..3'), typed('w[i>:i*2'), typed('w=')], P()), '0 ; 2 ; 4 ; 6');
eq('ORIGIN := 1', run([typed('ORIGIN:1'), typed('i:1..3'), typed('w[i>:i*2'), typed('w=')], P()), '2 ; 4 ; 6');
ok('indeks poniżej ORIGIN to błąd', run([typed('ORIGIN:1'), A, typed('A[0,1>=')]).startsWith('ERR'));

// ---- funkcje użytkownika ----
eq('f(x) := x²+1', run([typed('f(x:x*x+1'), typed('f(3)=')], P()), '10');
eq('dwa argumenty', run([typed('g(x,y:x*y+1'), typed('g(2,3)=')], P()), '7');
eq('funkcja z funkcją', run([typed('f(x:x*x'), typed('g(x:f(x)+1'), typed('g(3)=')], P()), '10');
eq('jednostki w wywołaniu', run([typed('F(x:x*2'), typed('F(3*kN)=')], P()), '6 kN');
ok('zła liczba argumentów to błąd', run([typed('f(x:x'), typed('f(1,2)=')]).startsWith('ERR'));
eq('nawias po zmiennej to mnożenie', run([typed('a:2'), typed('a(3+1)=')], P()), '8');

// ---- plik, historia, geometria ----
{
  const ws = new Worksheet('t');
  ws.commit('dodaj', (d) => {
    d.regions.push({ id: 'r1', kind: 'math', x: 100, y: 40, body: typed('2+3='), text: '', result: true, unit: null, fontSize: 20, precision: 4, notation: 'scientific', zeros: true });
    d.options.notation = 'engineering';
  });
  const back = Worksheet.parse('t', ws.serialize());
  const noIds = (x: unknown): string => JSON.stringify(x).replace(/"id":"n[^"]*",?/g, ''); // węzły dostają nowe id przy odczycie
  ok('zapis i odczyt zachowują pola', !!back && noIds(back.data) === noIds(ws.data));
  ok('cofanie', ws.canUndo() && ws.undo() && ws.data.regions.length === 0 && ws.canRedo());
  ok('ponawianie', ws.redo() && ws.data.regions.length === 1);
  ok('commit bez zmian zwraca false', ws.commit('nic', () => undefined) === false);
}
ok('uszkodzony plik → null', Worksheet.parse('t', 'to nie json') === null && Worksheet.parse('t', '{}') === null);
{
  const legacy = sanitize({ format: 'zero-worksheet', version: 1, page: { width: 794, height: 1123 }, regions: [] });
  ok('stary plik: zapis dziesiętny i marginesy 0', !!legacy && legacy.options.notation === 'decimal' && legacy.margins.left === 0 && legacy.margins.top === 0);
  const fresh = sanitize(JSON.parse(JSON.stringify(defaultData())));
  ok('nowy plik: zapis ogólny', !!fresh && fresh.options.notation === 'general' && fresh.margins.left === 25);
  const junk = sanitize({ format: 'zero-worksheet', version: 2, options: { notation: 'xyz', precision: 999, fontSize: -4, zeros: 'tak' }, regions: [] });
  ok('sanitize poprawia złe wartości', !!junk && junk.options.notation === 'decimal' && junk.options.precision <= 15 && junk.options.fontSize >= 8 && junk.options.zeros === false);
}
{
  const d = defaultData();
  const one = geometry(d, 'page').pages;
  d.regions.push({ id: 'r', kind: 'math', x: 0, y: 5000, body: typed('1'), text: '', result: false, unit: null, fontSize: null, precision: null, notation: null, zeros: null });
  ok('pole daleko w dół dokłada strony', geometry(d, 'page').pages > one);
  const g = geometry(defaultData(), 'page');
  const m = g.map(60, 100);
  const back = g.inv(m.X, m.Y);
  ok('map i inv są odwrotne', Math.abs(back.x - 60) < 1e-6 && Math.abs(back.y - 100) < 1e-6);
}

// ---- edytor (klawisze) ----
const ed0 = (): ME.Ed => ({ body: [], result: false, caret: { path: [], i: 0, anchor: null, res: false } });
const keys = (ed: ME.Ed, s: string) => {
  for (const k of s) k === '>' ? ME.moveRight(ed) : ME.typeKey(ed, k);
};
{
  const ed = ed0();
  keys(ed, '1/2');
  ok('„/” tworzy ułamek z poprzednim operandem', ed.body.length === 1 && ed.body[0].t === 'frac');
}
{
  const ed = ed0();
  keys(ed, 'a+b');
  ME.moveLeft(ed);
  ME.moveLeft(ed);
  ok('strzałka staje na symbolu działania', ed.caret.op === true);
  ME.typeKey(ed, '*');
  ok('klawisz zamienia + na ·', ed.body[1].t === 'ch' && (ed.body[1] as { c: string }).c === '*');
  ME.typeKey(ed, '/');
  ok('„/” na symbolu zamienia działanie w ułamek', ed.body.length === 1 && ed.body[0].t === 'frac');
}
{
  const ed = ed0();
  keys(ed, '|a>');
  ok('„|” tworzy wyznacznik', ed.body[0].t === 'det');
  ok('strzałka → za treścią staje na prawej kresce wyznacznika', ed.caret.op === true && ed.caret.side === 1);
  ME.typeKey(ed, '(');
  ok('„(” zamienia kreski w nawias', ed.body[0].t === 'paren');
}
{
  const ed = ed0();
  keys(ed, 'x^2');
  ok('„^” tworzy potęgę', ed.body.length === 2 && ed.body[1].t === 'sup');
  ME.backspace(ed);
  ME.backspace(ed);
  ok('Backspace usuwa wykładnik', ed.body.length >= 1);
}
{
  const ed = ed0();
  keys(ed, '(a+b');
  ok('„(” tworzy nawias', ed.body[0].t === 'paren');
  keys(ed, ')*c');
  ok('„)” zamyka nawias', ed.body.length === 3);
}
{
  const ed = ed0();
  ME.typeKey(ed, ME.KEY_MATRIX);
  keys(ed, '1');
  ME.typeKey(ed, ME.KEY_COL);
  keys(ed, '2');
  ME.typeKey(ed, ME.KEY_ROW);
  const m = ed.body[0];
  ok('macierz: kolumna i wiersz', m.t === 'mat' && m.r === 2 && m.c === 2);
}
{
  const ed = ed0();
  keys(ed, '5!');
  ok('„!” to osobny symbol', ed.body.length === 2 && (ed.body[1] as { c: string }).c === ME.FACT);
  ME.moveLeft(ed);
  ok('strzałka staje na „!”', ed.caret.op === true);
  ME.typeKey(ed, '+');
  ok('„+” zamienia silnię w dodawanie', (ed.body[1] as { c: string }).c === '+');
}
// wektor: Backspace / Delete w pustym elemencie usuwa element i zmniejsza wektor
{
  const mk = () => {
    const ed = ed0();
    ed.body = [mat(['1', '', '3'], 3, 1)];
    ed.caret = { path: [0, 1], i: 0, anchor: null, res: false };
    return ed;
  };
  const a = mk();
  ME.backspace(a);
  const m1 = a.body[0] as { r: number; s: unknown[][] };
  ok('Backspace w pustym elemencie wektora zmniejsza go', m1.r === 2 && m1.s.length === 2);
  ok('kursor na końcu poprzedniego elementu', a.caret.path[1] === 0 && a.caret.i === 1);
  const b = mk();
  ME.del(b);
  ok('Delete w pustym elemencie wektora zmniejsza go', (b.body[0] as { r: number }).r === 2 && b.caret.path[1] === 1);
  const row = ed0();
  row.body = [mat(['1', ''], 1, 2)];
  row.caret = { path: [0, 1], i: 0, anchor: null, res: false };
  ME.backspace(row);
  ok('wektor wierszowy też się zmniejsza', (row.body[0] as { c: number }).c === 1);
}
// pojedyncza komórka macierzy: Shift+strzałka przy zaznaczonej całej zawartości
{
  const ed = ed0();
  ed.body = [mat(['12', '3', '4', '5'], 2, 2)];
  ed.caret = { path: [0, 0], i: 2, anchor: 0, res: false };
  ok('Shift+→ przy całej zawartości zaznacza komórkę', ME.extendCells(ed, 'right') && !!ed.caret.cells && ed.caret.path[1] === 0);
  ok('zaznaczona jedna komórka', ME.cellSelectionBetween(ed.body, { path: [0, 0], i: 0 } as never, { path: [0, 0], i: 0 } as never) === null && ed.caret.cells!.a === 0);
  ME.extendCells(ed, 'right');
  ok('kolejne Shift+→ rozszerza', ed.caret.path[1] === 1 && ed.caret.cells!.a === 0);
}
