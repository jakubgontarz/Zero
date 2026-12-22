/** Pomocnicy testów logiki: budowa wzorów tak jak w edytorze (przez klawisze) i obliczanie arkusza. */
import * as ME from '../src/core/MathEdit.ts';
import { defaultData, newId } from '../src/core/Worksheet.ts';
import type { MathNode } from '../src/core/Worksheet.ts';
import { evalSheet } from '../src/core/MathEval.ts';
import type { NumView } from '../src/core/MathEval.ts';

export const ch = (c: string): MathNode => ({ id: newId(), t: 'ch', c }) as MathNode;
export const txt = (s: string): MathNode[] => s.split('').map(ch);
export const mat = (cells: string[], r: number, c: number): MathNode => ({ id: newId(), t: 'mat', r, c, s: cells.map(txt) }) as MathNode;
export const paren = (...inner: MathNode[]): MathNode => ({ id: newId(), t: 'paren', s: [inner] }) as MathNode;
export const call = (name: string, ...args: MathNode[][]): MathNode[] => [...txt(name), paren(...args.flatMap((a, i) => (i ? [ch(','), ...a] : a)))];

/** Wzór wpisany znak po znaku przez `ME.typeKey` (tak jak z klawiatury; `)` zamyka nawias, `>` to strzałka w prawo). */
export function typed(text: string): MathNode[] {
  const ed: ME.Ed = { body: [], result: false, caret: { path: [], i: 0, anchor: null, res: false } };
  for (const k of text) {
    if (k === '>') ME.moveRight(ed); // strzałka → (wyjście ze struktury)
    else ME.typeKey(ed, k);
  }
  return ed.body;
}

/** Linia programu: słowo kluczowe (jeśli jest) i reszta znaków; `programLine(1, 'if', 'x>0')`. */
export const kw = (c: string): MathNode => ch(c);
/** Program z linii `[poziom, węzły]`. */
export const prog = (...lines: [number, MathNode[]][]): MathNode => ({ id: newId(), t: 'prog', s: lines.map((l) => l[1]), lv: lines.map((l) => l[0]) }) as MathNode;

/** Jak `typed`, ale klawisze podane tablicą – bez znaku specjalnego `>` (w `typed` to strzałka, a tu bywa „większe”). */
export function typedKeys(keys: string[]): MathNode[] {
  const ed: ME.Ed = { body: [], result: false, caret: { path: [], i: 0, anchor: null, res: false } };
  for (const k of keys) ME.typeKey(ed, k);
  return ed.body;
}

export interface Opts {
  notation?: 'general' | 'decimal' | 'scientific' | 'engineering' | 'percent';
  zeros?: boolean;
  precision?: number;
}

/** Czysta urojona część pokazuje się jako `+2i` (bez części rzeczywistej). */
/** Oblicza kolejne pola (ciała wzorów) i zwraca tekst wyniku ostatniego: liczba, `a+bi`, elementy macierzy po średniku albo `ERR: komunikat`. */
export function run(bodies: MathNode[][], o: Opts = {}): string {
  const d = defaultData();
  d.options.notation = o.notation ?? 'decimal';
  d.options.zeros = o.zeros ?? false;
  d.options.precision = o.precision ?? 6;
  bodies.forEach((body, i) =>
    d.regions.push({ id: 'r' + i, kind: 'math', x: 0, y: i * 20, body, text: '', result: i === bodies.length - 1, unit: null, fontSize: null, precision: null, notation: null, zeros: null }),
  );
  const res = evalSheet(d).get('r' + (bodies.length - 1))?.res;
  if (!res) return '-';
  if (res.error) return 'ERR: ' + res.error;
  const nv = (x: NumView): string => `${x.mant}${x.exp !== undefined ? '·10^' + x.exp : ''}${x.im ? (x.im.neg ? '-' : '+') + x.im.mant + 'i' : ''}`;
  const out = res.num ? nv(res.num) : res.mat ? res.mat.cells.map((c) => (c.num ? nv(c.num) : '?')).join(' ; ') : '-';
  const unit = res.unitNodes ? ' ' + ME.nodesToText(res.unitNodes) : '';
  return (out + unit).replace(/−/g, '-'); // wyniki używają znaku minus U+2212; w testach zwykły „-”
}

let failed = 0;
export function eq(name: string, got: string, want: string): void {
  if (got === want) console.log('ok   ', name);
  else {
    failed++;
    console.log('FAIL ', name, '\n   got :', got, '\n   want:', want);
  }
}
export const ok = (name: string, cond: boolean): void => eq(name, String(cond), 'true');
export const done = (): never => process.exit(failed ? 1 : 0);
