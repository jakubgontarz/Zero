/**
 * Test każdej funkcji wbudowanej (tabela). Na końcu sprawdzenie pokrycia: funkcja zarejestrowana w `BUILTINS`, której tu brakuje,
 * powoduje błąd testu – dodając funkcję, dopisz tu przypadek.
 */
import { BUILTINS, CONSTANTS } from '../src/core/Builtins.ts';
import { ch, eq, mat, ok, run, txt, typed } from './helpers.ts';
import type { MathNode } from '../src/core/Worksheet.ts';

/** Zmienne pomocnicze definiowane przed wyrażeniem. */
const defs: Record<string, MathNode> = {
  A: mat(['1', '2', '3', '4'], 2, 2),
  B: mat(['3', '1', '1', '2'], 2, 2),
  S: mat(['2', '1', '1', '2'], 2, 2),
  v: mat(['3', '1', '2'], 3, 1),
  X: mat(['1', '2', '3'], 3, 1),
  Y: mat(['10', '20', '30'], 3, 1),
  E1: mat(['1', '0', '0'], 3, 1),
  E2: mat(['0', '1', '0'], 3, 1),
  p: mat(['-1', '0', '1'], 3, 1),
  r: mat(['5', '6'], 2, 1),
};
const def = (n: string): MathNode[] => [...txt(n), ch(':='), defs[n]];

/** [wyrażenie, oczekiwany wynik, użyte zmienne pomocnicze] */
type Case = [string, string, string[]?];
const cases: Record<string, Case[]> = {
  sin: [['sin(30*deg)=', '0.5']],
  cos: [['cos(60*deg)=', '0.5']],
  tan: [['tan(45*deg)=', '1']],
  sec: [['sec(0)=', '1']],
  csc: [['csc(30*deg)=', '2']],
  cot: [['cot(45*deg)=', '1']],
  asin: [['asin(1)=', '1.570796'], ['asin(2)=', '1.570796-1.316958i']],
  acos: [['acos(1)=', '0'], ['acos(2)=', '+1.316958i']],
  atan: [['atan(1)=', '0.785398']],
  acot: [['acot(1)=', '0.785398']],
  atan2: [['atan2(1,1)=', '0.785398']],
  sinh: [['sinh(0)=', '0']],
  cosh: [['cosh(0)=', '1']],
  tanh: [['tanh(0)=', '0']],
  asinh: [['asinh(0)=', '0']],
  acosh: [['acosh(1)=', '0'], ['acosh(0.5)=', '+1.047198i']],
  atanh: [['atanh(0)=', '0']],
  exp: [['exp(1)=', '2.718282'], ['exp(0)=', '1']],
  ln: [['ln(e)=', '1'], ['ln(-1)=', '+3.141593i']],
  log: [['log(100)=', '2'], ['log(8,2)=', '3']],
  sqrt: [['sqrt(16)=', '4'], ['sqrt(-4)=', '+2i']],
  Re: [['Re(3+4i)=', '3']],
  Im: [['Im(3+4i)=', '4']],
  arg: [['arg(1i)=', '1.570796']],
  conj: [['conj(3+4i)=', '3-4i']],
  abs: [['abs(-5)=', '5'], ['abs(3+4i)=', '5']],
  sign: [['sign(-3)=', '-1']],
  floor: [['floor(2.7)=', '2']],
  ceil: [['ceil(2.1)=', '3']],
  trunc: [['trunc(-2.7)=', '-2']],
  round: [['round(2.5)=', '3'], ['round(3.14159,2)=', '3.14']],
  mod: [['mod(7,3)=', '1']],
  combin: [['combin(5,2)=', '10']],
  permut: [['permut(5,2)=', '20']],
  gcd: [['gcd(12,18)=', '6'], ['gcd(12)=', '12']],
  lcm: [['lcm(4,6)=', '12'], ['lcm(7)=', '7']],
  max: [['max(1,5,3)=', '5']],
  min: [['min(4,2,9)=', '2']],
  sum: [['sum(1,2,3)=', '6'], ['sum(1i,2)=', '2+1i']],
  prod: [['prod(2,3,4)=', '24']],
  mean: [['mean(1,2,6)=', '3']],
  median: [['median(1,9,5)=', '5']],
  stdev: [['stdev(2,4,4,4,5,5,7,9)=', '2']],
  Stdev: [['Stdev(2,4,4,4,5,5,7,9)=', '2.13809']],
  var: [['var(2,4,4,4,5,5,7,9)=', '4']],
  Var: [['Var(2,4,4,4,5,5,7,9)=', '4.571429']],
  rows: [['rows(A)=', '2', ['A']]],
  cols: [['cols(v)=', '1', ['v']]],
  length: [['length(v)=', '3', ['v']]],
  last: [['last(v)=', '2', ['v']]],
  identity: [['identity(2)=', '1 ; 0 ; 0 ; 1']],
  diag: [['diag(v)=', '3 ; 0 ; 0 ; 0 ; 1 ; 0 ; 0 ; 0 ; 2', ['v']]],
  tr: [['tr(A)=', '5', ['A']]],
  stack: [['stack(A,A)=', '1 ; 2 ; 3 ; 4 ; 1 ; 2 ; 3 ; 4', ['A']]],
  augment: [['augment(A,A)=', '1 ; 2 ; 1 ; 2 ; 3 ; 4 ; 3 ; 4', ['A']]],
  submatrix: [['submatrix(A,1,1,0,0)=', '3', ['A']]],
  sort: [['sort(v)=', '1 ; 2 ; 3', ['v']]],
  reverse: [['reverse(v)=', '2 ; 1 ; 3', ['v']]],
  csort: [['csort(B,0)=', '1 ; 2 ; 3 ; 1', ['B']]],
  rsort: [['rsort(B,0)=', '1 ; 3 ; 2 ; 1', ['B']]],
  cross: [['cross(E1,E2)=', '0 ; 0 ; 1', ['E1', 'E2']]],
  norme: [['norme(A)=', '5.477226', ['A']]],
  norm1: [['norm1(A)=', '6', ['A']]],
  normi: [['normi(A)=', '7', ['A']]],
  rank: [['rank(A)=', '2', ['A']]],
  rref: [['rref(A)=', '1 ; 0 ; 0 ; 1', ['A']]],
  eigenvals: [['eigenvals(S)=', '3 ; 1', ['S']], ['eigenvals(A)=', '5.372281 ; -0.372281', ['A']]],
  eigenvecs: [['eigenvecs(S)=', '0.707107 ; 0.707107 ; 0.707107 ; -0.707107', ['S']]],
  linterp: [['linterp(X,Y,2.5)=', '25', ['X', 'Y']]],
  lsolve: [['lsolve(A,r)=', '-4 ; 4.5', ['A', 'r']]],
  polyroots: [['polyroots(p)=', '-1 ; 1', ['p']]],
  root: [['root(27,3)=', '3'], ['root(x*x-2,x,0,2)=', '1.414214'], ['root(x*x-2,x)=', '1.414214', ['x1']]],
};
defs.x1 = txt('1') as unknown as MathNode; // wartość początkowa dla root(f(x), x): `x := 1`

for (const [name, list] of Object.entries(cases))
  for (const [expr, want, used = []] of list) {
    const setup = used.map((u) => (u === 'x1' ? typed('x:1') : def(u)));
    eq(`${name}: ${expr}`, run([...setup, typed(expr)], { precision: 6 }), want);
  }

// stałe
eq('π', run([typed('π=')], { precision: 6 }), '3.141593');
eq('pi', run([typed('pi=')], { precision: 6 }), '3.141593');
eq('e', run([typed('e=')], { precision: 6 }), '2.718282');
eq('deg', run([typed('deg=')], { precision: 6 }), '0.017453');

// pokrycie: każda funkcja i stała musi mieć przypadek testowy
for (const n of Object.keys(BUILTINS)) ok(`pokrycie testami: ${n}`, n in cases);
for (const c of Object.keys(CONSTANTS)) ok(`pokrycie testami (stała): ${c}`, ['π', 'pi', 'e', 'deg'].includes(c));
