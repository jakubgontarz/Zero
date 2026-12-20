/** Testy operatorów porównania i logicznych: < > ≤ ≥ == ≠ ∧ ∨ ¬ (prawda = 1, fałsz = 0). */
import * as ME from '../src/core/MathEdit.ts';
import { Worksheet, defaultData, sanitize } from '../src/core/Worksheet.ts';
import { ch, eq, mat, ok, run, txt, typedKeys } from './helpers.ts';

const EQ = ME.KEY_EQ;
/** Wzór z klawiszy zapisanych jak w pisaniu: `k('1<2')`; znaki specjalne: `=` w środku zamienia < i > na ≤ ≥, `#` = logiczne „równe”, `!` to silnia. */
const k = (s: string) => typedKeys([...s].map((c) => (c === '#' ? EQ : c)));
const r = (s: string) => run([k(s)]);

// ---- porównania ----
eq('1<2 → 1', r('1<2='), '1');
eq('1>2 → 0', r('1>2='), '0');
eq('2>1 → 1', r('2>1='), '1');
eq('2<1 → 0', r('2<1='), '0');
eq('2<=2 → 1 (< i =)', r('2<=2='), '1');
eq('3<=2 → 0', r('3<=2='), '0');
eq('2>=2 → 1 (> i =)', r('2>=2='), '1');
eq('2>=3 → 0', r('2>=3='), '0');
eq('2≤3', r('2≤3='), '1');
eq('3≥4', r('3≥4='), '0');
eq('2#2 → 1', r('2#2='), '1');
eq('2#3 → 0', r('2#3='), '0');
eq('2≠3 → 1', r('2≠3='), '1');
eq('2≠2 → 0', r('2≠2='), '0');
eq('liczby ujemne: -3<-2', r('-3<-2='), '1');
eq('arytmetyka wiąże mocniej: 1+1#2', r('1+1#2='), '1');
eq('2*3>5', r('2*3>5='), '1');
eq('tolerancja: 0.1+0.2#0.3', r('0.1+0.2#0.3='), '1');
eq('tolerancja: 0.1+0.2≤0.3', r('0.1+0.2≤0.3='), '1');
eq('tolerancja: 0.1+0.2<0.3', r('0.1+0.2<0.3='), '0');

// ---- łańcuch: a<b<c = (a<b)∧(b<c) ----
eq('1<2<3', r('1<2<3='), '1');
eq('1<3<2', r('1<3<2='), '0');
eq('1<2<=2', r('1<2<=2='), '1');
eq('3>2>1', r('3>2>1='), '1');

// ---- działania logiczne ----
eq('1<2 ∧ 2<3', r('1<2∧2<3='), '1');
eq('1<2 ∧ 3<2', r('1<2∧3<2='), '0');
eq('1>2 ∨ 2<3', r('1>2∨2<3='), '1');
eq('1>2 ∨ 3<2', r('1>2∨3<2='), '0');
eq('¬0', r('¬0='), '1');
eq('¬5 (niezerowa liczba to prawda)', r('¬5='), '0');
eq('¬ obejmuje porównanie: ¬1<2', r('¬1<2='), '0');
eq('¬ i ∧: ¬0∧1', r('¬0∧1='), '1');
eq('∧ wiąże mocniej niż ∨: 1∨0∧0', r('1∨0∧0='), '1');
eq('∧ wiąże mocniej niż ∨: 0∧0∨1', r('0∧0∨1='), '1');
eq('nawias: (1∨0)∧0', r('(1∨0)∧0='), '0');
eq('liczba zespolona jest prawdą', r('¬3i='), '0');
eq('minus po znaku porównania to znak liczby: 1>-1', r('1>-1='), '1');

// ---- jednostki ----
eq('2 m < 3 m', r('2*m<3*m='), '1');
eq('100 cm # 1 m', r('100*cm#1*m='), '1');
eq('1 m > 50 cm', r('1*m>50*cm='), '1');
ok('2 m < 3 s → błąd jednostek', r('2*m<3*s=').startsWith('ERR'));
eq('0 pasuje do każdej jednostki', r('0<5*m='), '1');

// ---- zmienne i funkcje użytkownika ----
eq('x:=3, x>2', run([k('x:3'), k('x>2=')]), '1');
eq('f(x):=x>2, f(3)', run([k('f(x):x>2'), k('f(3)=')]), '1');
eq('f(x):=x>2, f(1)', run([k('f(x):x>2'), k('f(1)=')]), '0');
eq('wynik porównania przypisany do zmiennej', run([k('b:1<2'), k('b+1=')]), '2');

// ---- macierze (element po elemencie) ----
const v = mat(['1', '2', '3'], 3, 1);
eq('wektor > liczba', run([[v, ch('>'), ...txt('2')]]), '0 ; 0 ; 1');
eq('liczba ≤ wektor', run([[...txt('2'), ch('≤'), v]]), '0 ; 1 ; 1');
eq('wektor == wektor', run([[v, ch('=='), mat(['1', '0', '3'], 3, 1)]]), '1 ; 0 ; 1');
eq('¬ na wektorze', run([[ch('¬'), mat(['0', '2', '0'], 3, 1)]]), '1 ; 0 ; 1');
ok('różne wymiary macierzy → błąd', run([[v, ch('=='), mat(['1', '2'], 2, 1)]]).startsWith('ERR'));

// ---- błędy ----
ok('1< bez prawego operandu', run([k('1<')]).startsWith('ERR'));
ok('1∧ bez prawego operandu', run([k('1∧')]).startsWith('ERR'));
ok('¬ bez operandu', run([k('¬')]).startsWith('ERR'));
ok('zespolone nie mają porządku (1i<2)', run([[...txt('1i'), ch('<'), ...txt('2')]]).startsWith('ERR'));
eq('zespolone można porównać na równość', run([[...txt('1+2i'), ch('=='), ...txt('1+2i')]]), '1');

// ---- edytor ----
const body = (s: string): string[] => k(s).map((n) => (n.t === 'ch' ? n.c : '?'));
eq('< i = daje ≤', JSON.stringify(body('1<=2')), JSON.stringify(['1', '≤', '2']));
eq('> i = daje ≥', JSON.stringify(body('1>=2')), JSON.stringify(['1', '≥', '2']));
eq('Ctrl+= wstawia ==', JSON.stringify(body('1#2')), JSON.stringify(['1', '==', '2']));
eq('nazwy rozdziela znak porównania (a<b)', JSON.stringify(body('a<b')), JSON.stringify(['a', '<', 'b']));
eq('tekst do schowka', ME.nodesToText(k('1≤2')), '1≤2');

// zaznaczony symbol: klawisz go zamienia
{
  const ed: ME.Ed = { body: k('1<2'), result: false, caret: { path: [], i: 1, anchor: null, res: false, op: true } };
  ME.typeKey(ed, '=');
  eq('zaznaczone < i = → ≤', (ed.body[1] as { c: string }).c, '≤');
  ME.typeKey(ed, '>');
  eq('zaznaczone ≤ i > → >', (ed.body[1] as { c: string }).c, '>');
  ME.typeKey(ed, '∧');
  eq('zaznaczone > i ∧ → ∧', (ed.body[1] as { c: string }).c, '∧');
  ME.typeKey(ed, '+');
  eq('zaznaczone ∧ i + → +', (ed.body[1] as { c: string }).c, '+');
  ME.typeKey(ed, EQ);
  eq('zaznaczone + i logiczne = → ==', (ed.body[1] as { c: string }).c, '==');
  eq('zamiana zostawia operandy', JSON.stringify(ed.body.map((n) => (n.t === 'ch' ? n.c : '?'))), JSON.stringify(['1', '==', '2']));
  ok('isEditOp: znak porównania można zaznaczyć', ME.isEditOp(ed.body[1]));
}

// zaznaczenie + znak o niższym priorytecie: nawias tylko tam, gdzie trzeba
{
  const mk = (text: string, ins: string): string => {
    const ed: ME.Ed = { body: k(text), result: false, caret: { path: [], i: text.length, anchor: 0, res: false } };
    ME.typeKey(ed, ins);
    return ME.nodesToText(ed.body);
  };
  eq('(a+b) < nie dostaje nawiasu', mk('a+b', '<'), 'a+b<');
  eq('(a<b) + dostaje nawias', mk('a<b', '+'), '(a<b)+');
  eq('(a<b) ∧ nie dostaje nawiasu', mk('a<b', '∧'), 'a<b∧');
  eq('(a∧b) < dostaje nawias', mk('a∧b', '<'), '(a∧b)<');
  eq('(a+b) · dostaje nawias (bez zmian)', mk('a+b', '*'), '(a+b)*');
}

// ---- zapis i odczyt pliku ----
{
  const d = defaultData();
  d.regions.push({ id: 'r1', kind: 'math', x: 0, y: 0, body: [ch('1'), ch('≤'), ch('2'), ch('∧'), ch('¬'), ch('0'), ch('∨'), ch('1'), ch('=='), ch('1'), ch('≠'), ch('0')], text: '', result: true, unit: null, fontSize: null, precision: null, notation: null, zeros: null });
  const ws = new Worksheet('t', d);
  const back = Worksheet.parse('t', ws.serialize());
  const body = back?.data.regions[0].body.map((n) => (n.t === 'ch' ? n.c : '?')).join(' ');
  eq('plik zachowuje znaki porównania i logiczne', body ?? '', '1 ≤ 2 ∧ ¬ 0 ∨ 1 == 1 ≠ 0');
  ok('sanitize nie gubi ==', !!sanitize(JSON.parse(ws.serialize())));
}
void txt;
