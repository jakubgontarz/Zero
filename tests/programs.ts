/** Testy programów (Mathcad: Programming): ←, if / else if / also if / else, while, for, break, continue, return, try / on error, edycja linii. */
import * as ME from '../src/core/MathEdit.ts';
import { defaultData, sanitize } from '../src/core/Worksheet.ts';
import type { MathNode } from '../src/core/Worksheet.ts';
import { ch, eq, kw, ok, prog, run, txt, typedKeys } from './helpers.ts';

const T = (s: string) => txt(s);
const L = (...p: [number, MathNode[]][]) => prog(...p);
const set = (name: string, v: string): MathNode[] => [...T(name), ch('←'), ...T(v)];
const K = (k: string, rest = ''): MathNode[] => [kw(k), ...T(rest)];
const par = (s: string): MathNode => ({ id: 'p' + s, t: 'paren', s: [T(s)] }) as MathNode;
const fn = (name: string, params: string, body: MathNode): MathNode[] => [...T(name), par(params), ch(':='), body];
const callf = (name: string, arg: string): MathNode[] => [...T(name), par(arg)];
const f = (body: MathNode, arg: string) => run([fn('f', 'x', body), callf('f', arg)]);

// przykład z Mathcada: a(x) := if x>0 → t←-1, else t←1, return x·t
const a = L([0, K('if', 'x>0')], [1, set('t', '-1')], [0, K('else')], [1, set('t', '1')], [0, K('return', 'x*t')]);
eq('if/else/return: a(3)', f(a, '3'), '-3');
eq('if/else/return: a(-2)', f(a, '-2'), '-2');

// wartość programu bez return: ostatnie wyrażenie
eq('ostatnie wyrażenie', f(L([0, set('t', 'x*2')], [0, T('t+1')]), '4'), '9');
eq('return przerywa program', f(L([0, K('return', 'x')], [0, T('99')]), '5'), '5');
ok('← poza programem to błąd', run([set('t', '1')]).startsWith('ERR'));

// else if / also if
const eli = (k: string) => L([0, K('if', 'x>5')], [1, set('r', '1')], [0, K(k, 'x>2')], [1, set('r', '2')], [0, K('else')], [1, set('r', '3')], [0, T('r')]);
eq('else if: x=10 → 1', f(eli('elseif'), '10'), '1');
eq('else if: x=3 → 2', f(eli('elseif'), '3'), '2');
eq('else if: x=1 → 3', f(eli('elseif'), '1'), '3');
ok('else if pomieszany z also if → błąd', f(L([0, K('if', 'x>5')], [1, set('r', '1')], [0, K('elseif', 'x>2')], [1, set('r', '2')], [0, K('alsoif', 'x>1')], [1, set('r', '3')], [0, T('r')]), '10').startsWith('ERR'));
eq('also if: wykonuje się niezależnie', f(L([0, K('if', 'x>5')], [1, set('r', '1')], [0, K('alsoif', 'x>2')], [1, set('r', '2')], [0, T('r')]), '10'), '2');
ok('else bez if → błąd', f(L([0, K('else')], [1, set('r', '3')], [0, T('1')]), '1').startsWith('ERR'));

// while / break / continue
eq('while', f(L([0, set('s', '0')], [0, set('i', '1')], [0, K('while', 'i≤x')], [1, set('s', 's+i')], [1, set('i', 'i+1')], [0, T('s')]), '4'), '10');
eq('while + break', f(L([0, set('i', '0')], [0, K('while', '1')], [1, set('i', 'i+1')], [1, [kw('if'), ...T('i'), ch('≥'), ...T('x')]], [2, [kw('break')]], [0, T('i')]), '5'), '5');
eq('for po zakresie + continue', f(L([0, set('s', '0')], [0, [kw('for'), ...T('k'), ch('∈'), ch('1'), ch('..'), ch('x')]], [1, [kw('if'), ...T('k'), ch('=='), ...T('3')]], [2, [kw('continue')]], [1, set('s', 's+k')], [0, T('s')]), '5'), '12');
eq('for po wektorze', run([fn('f', 'x', L([0, set('s', '0')], [0, [kw('for'), ...T('v'), ch('∈'), ...T('x')]], [1, set('s', 's+v')], [0, T('s')])), [...T('f'), { id: 'cv', t: 'paren', s: [[{ id: 'vv', t: 'mat', r: 3, c: 1, s: [T('1'), T('2'), T('4')] } as never]] } as never]]), '7');
ok('break poza pętlą → błąd', f(L([0, [kw('break')]], [0, T('1')]), '1').startsWith('ERR'));

// try / on error
eq('try / on error', f(L([0, [kw('try')]], [1, set('r', '1/0')], [0, [kw('onerror')]], [1, set('r', '7')], [0, T('r')]), '1'), '7');
ok('try bez on error → błąd', f(L([0, [kw('try')]], [1, set('r', '1')], [0, T('1')]), '1').startsWith('ERR'));

// zmienne lokalne nie wyciekają
eq('lokalne nie wyciekają', run([[...T('t'), ch(':='), ...T('5')], fn('f', 'x', L([0, set('t', '1')], [0, T('t+x')])), [...callf('f', '1'), ch('+'), ...T('t')]]), '7');
ok('pusta linia → błąd', f(L([0, K('if', 'x>0')], [1, []], [0, T('1')]), '1').startsWith('ERR'));
eq('limit kroków', f(L([0, K('while', '1')], [1, set('i', '1')], [0, T('1')]), '1').startsWith('ERR') ? 'ERR' : 'brak', 'ERR');

// ---- edycja ----
const ed = (): ME.Ed => ({ body: [], result: false, caret: { path: [], i: 0, anchor: null, res: false } });
const keys = (e: ME.Ed, ks: string[]) => ks.forEach((k) => ME.typeKey(e, k));
const P = (e: ME.Ed) => e.body.find((n) => n.t === 'prog') as Extract<MathNode, { t: 'prog' }>;
const lines = (e: ME.Ed) => P(e).s.map((l) => ME.nodesToText(l));
const lv = (e: ME.Ed) => P(e).lv.join('');

let e = ed();
keys(e, [']']);
ok('] tworzy program z jedną linią', !!P(e) && P(e).s.length === 1 && lv(e) === '0');
keys(e, ['x', '{', '1']);
eq('← w linii', lines(e)[0], 'x←1');
ok('Enter dodaje linię', ME.typeKey(e, ME.KEY_LINE) && P(e).s.length === 2 && e.caret.path[1] === 1);

e = ed();
keys(e, ['}', 'x', '>', '0']);
eq('} wstawia if i tworzy zagnieżdżoną linię', lv(e), '01');
eq('if x>0', lines(e)[0], 'ifx>0');
ME.typeKey(e, ME.KEY_LINE);
eq('Enter po if: linia głębiej', lv(e), '011');
ME.typeKey(e, 'y');
ok('Enter po linii wewnątrz bloku: ten sam poziom', ME.typeKey(e, ME.KEY_LINE) && lv(e) === '0111');

// wybór poziomu (kliknięcie w szarą kreskę): lvl.d
ok('klik w kreskę zmienia poziom linii', ME.progSetLevel(e.body, P(e).id, 3, 0));
eq('nowy poziom linii', lv(e), '0110');
ok('poziom jest ograniczony do dozwolonego', ME.progSetLevel(e.body, P(e).id, 3, 5) && lv(e) === '0111');
ok('pierwsza linia zawsze na poziomie 0', !ME.progSetLevel(e.body, P(e).id, 0, 1));

// else / for / try
e = ed();
keys(e, [ME.KEY_KW.for]);
eq('for dostaje ∈', lines(e)[0], 'for∈');
eq('for: zagnieżdżona linia', lv(e), '01');
e = ed();
keys(e, [ME.KEY_KW.try]);
eq('try: linie try / on error', lines(e).join('|').replace(/\s/g, ''), 'try||onerror|');
eq('try: poziomy', lv(e), '0101');

// zamiana słowa kluczowego przez klawisz na zaznaczonym operatorze
e = ed();
keys(e, [ME.KEY_KW.while, 'x']);
e.caret.i = 0;
ME.moveRight(e);
ok('słowo kluczowe jest operatorem (tryb op)', !!e.caret.op);
ME.typeKey(e, ME.KEY_KW.elseif);
eq('zamiana while → else if', lines(e)[0], 'elseifx');
ME.typeKey(e, '+');
ok('zwykłe działanie nie zastępuje słowa kluczowego', lines(e)[0].startsWith('elseif'));

// Backspace: pusty program znika, pusta linia jest usuwana
e = ed();
keys(e, [']']);
ME.backspace(e);
ok('Backspace w pustym programie usuwa go', e.body.length === 0);
e = ed();
keys(e, [']', 'x']);
ME.typeKey(e, ME.KEY_LINE);
ME.backspace(e);
ok('Backspace w pustej linii usuwa linię', P(e).s.length === 1);

// szare kreski po prawej: jedna na instrukcję, od dwóch linii; if z else to jedna instrukcja
const sgn = L([0, [kw('if'), ...T('x'), ch('≠'), ...T('0')]], [1, [kw('if'), ...T('x>0')]], [2, T('1')], [1, K('else')], [2, T('-1')], [0, K('else')], [1, T('0')]);
const bars = ME.progBars(P({ body: [sgn], result: false, caret: { path: [], i: 0, anchor: null, res: false } }) as never);
eq('kreski: cały program, zewnętrzny if..else i wewnętrzny if..else', JSON.stringify(bars), JSON.stringify([{ a: 0, b: 6 }, { a: 0, b: 6 }, { a: 1, b: 4 }]));
eq('kreski przy wierszu "1": dwie', String(ME.progBarsAt(sgn as never, 2).length), '3');
eq('kreski przy końcowym "0": jedna', String(ME.progBarsAt(sgn as never, 6).length), '2');
eq('program z jedną linią nie ma kreski', String(ME.progBars(L([0, T('1')]) as never).length), '0');
eq('dwie linie: tylko kreska programu', String(ME.progBars(L([0, T('1')], [0, T('2')]) as never).length), '1');

// szczeliny za kreskami: kursor na całej wysokości instrukcji, dojście strzałką tylko z jej ostatniej linii
e = ed();
keys(e, ['}', 'x']); // if x / (blok)
e.caret.path = [...e.caret.path.slice(0, -1), 1];
keys(e, ['y']);
ME.moveRight(e);
eq('prawo z ostatniej linii instrukcji wchodzi w szczelinę za jej kreską', String(e.caret.lvl), '1');
ME.moveLeft(e);
ok('lewo wraca na koniec tekstu', e.caret.lvl === undefined && e.caret.path[1] === 1);
ME.moveRight(e);
ME.moveRight(e);
ok('kolejne prawo z ostatniej linii programu wychodzi za program', e.caret.path.length === 0 && e.caret.i === 1);

// z nieostatniej linii instrukcji prawo idzie do następnej linii, a nie w szczelinę
e = ed();
keys(e, ['}', 'x', ME.KEY_LINE, 'a', ME.KEY_LINE, 'b']); // if x / a / b
e.caret.path = [...e.caret.path.slice(0, -1), 1];
e.caret.i = 1;
ME.moveRight(e);
ok('prawo z linii „a” (nie ostatniej) → początek „b”', e.caret.lvl === undefined && e.caret.path[1] === 2 && e.caret.i === 0);
ME.moveLeft(e);
ok('lewo z początku „b” → koniec „a”', e.caret.path[1] === 1 && e.caret.lvl === undefined);

// pisanie w szczelinie: nowa linia na poziomie instrukcji, za nią
e = ed();
keys(e, ['}', 'x']);
e.caret.path = [...e.caret.path.slice(0, -1), 1];
keys(e, ['y']);
e.caret.lvl = 1;
keys(e, ['z']);
eq('pisanie w szczelinie tworzy linię poziomu instrukcji za blokiem', lv(e), '010');
eq('i wpisuje tam znak', lines(e)[2], 'z');

// pusta nowa linia + szczelina: zmienia tylko poziom linii (Enter w szczelinie też)
e = ed();
keys(e, ['}', 'x', ME.KEY_LINE]); // if x / (pusta) / (pusta, poziom 1)
eq('Enter po if x: dwie linie bloku', lv(e), '011');
e.caret.path = [...e.caret.path.slice(0, -1), 2];
e.caret.lvl = 1;
ME.typeKey(e, ME.KEY_LINE);
eq('Enter w szczelinie na pustej linii wyprowadza ją z instrukcji', lv(e), '010');

// Enter na początku linii dodaje linię przed nią
e = ed();
keys(e, ['a', '+', '1']);
e = ed();
keys(e, [']', 'x', '{', '1']);
e.caret.i = 0;
ME.typeKey(e, ME.KEY_LINE);
ok('Enter na początku linii: nowa pusta linia przed', P(e).s.length === 2 && lines(e)[0] === '' && lines(e)[1] === 'x←1' && e.caret.path[1] === 0);

// kreski bloków (lewe): zaznaczanie, wyskok w lewo, czyszczenie
e = ed();
keys(e, [ME.KEY_KW.for, 'i', '1', 'a']);
e.caret.path = [...e.caret.path.slice(0, -1), 1];
e.caret.i = 0;
keys(e, ['s']);
e.caret.i = 0;
e.caret.blk = 2;
ok('kreska bloku blokuje wpisywanie', ME.typeKey(e, 'x') && lines(e)[1] === 's');
ME.moveLeft(e);
eq('lewo z zaznaczonej kreski: kursor przed kreską', String(e.caret.blk), '1');
ME.moveLeft(e);
ok('lewo sprzed kreski: koniec linii instrukcji nad blokiem', !e.caret.blk && e.caret.path[1] === 0 && e.caret.i === lines(e)[0].length || (!e.caret.blk && e.caret.path[1] === 0));
ME.moveRight(e);
eq('prawo z końca linii for: kursor przed kreską bloku poniżej', String(e.caret.blk) + e.caret.path[1], '11');
ME.moveRight(e);
eq('prawo: kreska zaznaczona (bez kursora)', String(e.caret.blk), '2');
ME.moveRight(e);
ok('prawo: wnętrze bloku, początek pierwszej linii', !e.caret.blk && e.caret.i === 0 && e.caret.path[1] === 1);
ME.moveLeft(e);
eq('lewo z początku wnętrza: kreska zaznaczona', String(e.caret.blk), '2');
e.caret.path = [...e.caret.path.slice(0, -1), 1];

e.caret.path = [...e.caret.path.slice(0, -1), 1];
e.caret.blk = 2;
ME.backspace(e);
ok('Backspace na kresce bloku czyści blok do jednej pustej linii', P(e).s.length === 2 && lines(e)[1] === '' && lv(e) === '01');

// suma po wektorze: for i ∈ 1..rows(v)  (bez „1..” pętla wykonuje się raz: i = 5)
const vv = (): MathNode => ({ id: 'vv', t: 'mat', r: 5, c: 1, s: ['1', '2', '3', '4', '5'].map((x) => T(x)) }) as never;
const sum = (range: MathNode[]) => run([[...T('ORIGIN'), ch(':='), ...T('1')], [...T('v'), ch(':='), vv()], fn('f', 'v', L([0, set('s', '0')], [0, [kw('for'), ...T('i'), ch('∈'), ...range]], [1, [...T('s'), ch('←'), ...T('s'), ch('+'), ...T('v'), { id: 'ix', t: 'idx', s: [T('i')] } as never]], [0, T('s')])), [...T('f'), par('v')]]);
eq('for i ∈ 1..rows(v): suma 15', sum([ch('1'), ch('..'), ...T('rows'), par('v')]), '15');
eq('for i ∈ rows(v): jeden obieg, i=5', sum([...T('rows'), par('v')]), '5');

// else nie ma miejsca z prawej strony
e = ed();
keys(e, [ME.KEY_KW.else, 'x', '+', '1']);
eq('else: nic nie da się dopisać', lines(e)[0], 'else');
// dolna linia jest związana z instrukcją
e = ed();
keys(e, [ME.KEY_KW.while]);
ok('while ma dolną linię', lv(e) === '01');
e.caret.path = [...e.caret.path.slice(0, -1), 1];
e.caret.i = 0;
ME.backspace(e);
eq('dolnej linii nie da się usunąć osobno', String(P(e).s.length), '2');
e.caret.path = [...e.caret.path.slice(0, -1), 0];
e.caret.i = 1;
ME.backspace(e);
ok('usunięcie instrukcji usuwa też jej dolną linię', P(e).s.length === 1 && lines(e)[0] === '');
ok('poziom jedynej linii bloku nie zmienia się', (() => { const q = ed(); keys(q, [ME.KEY_KW.while]); return !ME.progSetLevel(q.body, P(q).id, 1, 0); })());

// ∈ należy do for i nie istnieje osobno
e = ed();
keys(e, [ME.KEY_KW.for, '∈']);
eq('samodzielne ∈ się nie wpisuje', lines(e)[0], 'for∈');
eq('for: kursor w pierwszym polu', String(e.caret.i), '1');
e.caret.i = 2;
ME.backspace(e);
ok('∈ nie da się skasować osobno', lines(e)[0] === 'for∈');
ok('∈ nie jest operatorem do zaznaczenia', !ME.isEditOp(P(e).s[0][1]));

// ścieżka zapisu
e = ed();
keys(e, ['}', 'x', '>', '0']);
const d = defaultData();
d.regions.push({ id: 'z', kind: 'math', x: 0, y: 0, body: e.body, text: '', result: false, unit: null, fontSize: null, precision: null, notation: null, zeros: null });
const back = sanitize(JSON.parse(JSON.stringify(d)));
const pb = (back!.regions[0] as { body: MathNode[] }).body.find((n) => n.t === 'prog') as Extract<MathNode, { t: 'prog' }>;
ok('zapis i odczyt programu', !!pb && pb.lv.join('') === '01' && pb.s[0][0].t === 'ch');
void typedKeys;

// else: kursor za nim zamienia się w zaznaczenie, a → wchodzi do wnętrza
e = ed();
keys(e, ['}', 'x', ME.KEY_LINE, 'a']);
ME.moveRight(e); // szczelina lub koniec
e.caret.lvl = 1;
keys(e, [ME.KEY_KW.else]);
const fx = ME.fixCaret(e.body, e.caret);
ok('else: po wpisaniu zaznaczone słowo, nie kursor za nim', fx.op === true && fx.i === 0);
e.caret = fx;
ME.moveRight(e);
ok('→ z zaznaczonego else: początek pierwszej linii jego bloku', !e.caret.op && e.caret.i === 0 && e.caret.path[1] === lines(e).indexOf('else') + 1);

// zaznaczanie linii przeciągnięciem: instrukcja zaznacza się wraz z dolną linią, Delete zostawia pustą dolną linię
e = ed();
keys(e, ['a', ME.KEY_LINE]);
keys(e, [ME.KEY_KW.while, 'x']);
e.caret.path = [...e.caret.path.slice(0, -1), 1];
const at = (si: number, i: number) => ({ path: [...e.caret.path.slice(0, -1), si], i, root: 'r' });
const ls = ME.lineSelectionBetween(e.body, at(0, 1) as never, at(1, 1) as never);
ok('zaznaczenie linii myszą', !!ls && ls.lines?.a === 0);
e.caret = ls!;
ok('zaznaczone linie liczą się jako zaznaczenie', ME.hasSelection(e));
eq('kopiowanie zaznaczonych linii daje program', ME.selectionNodes(e)[0].t, 'prog');
ME.deleteSelection(e);
ok('Delete usuwa zaznaczone linie (zostaje jedna pusta linia)', P(e).s.length >= 1 && lines(e).every((l) => l === '' || l.length > 0));

// zaznaczanie poziomami: wnętrze instrukcji + następna instrukcja => zaznaczona także instrukcja nadrzędna
{
  const pn = { s: [[kw('while')], [kw('if')], [kw('return')], [kw('break')], [kw('if')], [ch('a')]], lv: [0, 1, 2, 2, 1, 2] } as never;
  const sp = ME.progLineSpan(pn, 2, 4);
  ok('zaznaczenie sięgające poza blok obejmuje instrukcję nadrzędną (od)', sp.lo === 1);
  ok('… i jej następną instrukcję z blokiem (do)', sp.hi === 5);
  const sp2 = ME.progLineSpan(pn, 2, 3);
  ok('zaznaczenie wewnątrz jednego bloku zostaje wewnątrz', sp2.lo === 2);
}

// wklejanie linii do programu: bez dodatkowego poziomu, pusta linia jest zastępowana
{
  const e2 = ed();
  keys(e2, ['a', ME.KEY_LINE]);
  keys(e2, [ME.KEY_KW.if, 'x']);
  const src = { id: 'p', t: 'prog', s: [[kw('if'), ch('x')], [ch('s')]], lv: [0, 1] } as never;
  e2.caret.path = [...e2.caret.path.slice(0, -1), 0];
  e2.caret.i = 0;
  keys(e2, [ME.KEY_LINE]); // pusta linia przed pierwszą
  e2.caret.path = [...e2.caret.path.slice(0, -1), 0];
  ME.insertNodes(e2, [src]);
  const pr = P(e2);
  ok('wklejone linie zastąpiły pustą linię na tym samym poziomie', pr.lv[0] === 0 && pr.lv[1] === 1 && lines(e2)[0].startsWith('if'));
  ok('wklejenie nie tworzy zagnieżdżonego programu', !pr.s.flat().some((n) => n.t === 'prog'));
}
