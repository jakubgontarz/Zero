/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Obliczenia arkusza: analiza wzoru (ciąg węzłów → drzewo), jednostki i wartości z wymiarem, wyliczenie całego arkusza
 * w kolejności od góry do dołu (w wierszu od lewej do prawej) oraz formatowanie wyników.
 *
 * Zasada „jak w zeszycie”: nazwa, której nie zdefiniowano wcześniej jako zmienna, a która jest znaną jednostką (np. m),
 * oznacza jednostkę. Zmienna zdefiniowana później niż jej użycie nie jest brana pod uwagę, więc zmienne można
 * przedefiniowywać.
 */

import { newId, isBrk, brkOp, isCmp, isLogic, NOT, isKw, isProgCh, KW_EXPR, LARROW, IN_OP } from './Worksheet.ts';
import type { MathNode, Notation, Region, SheetData, CmpOp, LogicOp, ProgKw } from './Worksheet.ts';
import { BUILTINS, CONSTANTS } from './Builtins.ts';
import { cadd, cdiv, cmul, cpow, csub, cabs, clog, cexp, csqrt, type C } from './Complex.ts';

/** Błąd obliczeń; `ids` to identyfikatory węzłów wzoru, które mają zostać zaznaczone na czerwono. */
export class MathError extends Error {
  constructor(
    msg: string,
    public ids: string[] = [],
  ) {
    super(msg);
  }
}

// ------------------------------------------------------------------------------------------------
// Jednostki i wartości
// ------------------------------------------------------------------------------------------------

/** Wymiar fizyczny: wykładniki [długość (m), masa (kg), czas (s)]. */
export type Dim = [number, number, number];
export const NODIM: Dim = [0, 0, 0];

interface UnitDef {
  /** mnożnik do jednostki podstawowej SI (m, kg, s) */
  f: number;
  d: Dim;
}

const L: Dim = [1, 0, 0];
const M: Dim = [0, 1, 0];
const T: Dim = [0, 0, 1];

/** Obsługiwane jednostki. Dopisanie nowej to jedna linijka. */
export const UNITS: Record<string, UnitDef> = {
  mm: { f: 1e-3, d: L },
  cm: { f: 1e-2, d: L },
  m: { f: 1, d: L },
  km: { f: 1e3, d: L },
  mg: { f: 1e-6, d: M },
  g: { f: 1e-3, d: M },
  kg: { f: 1, d: M },
  t: { f: 1e3, d: M },
  ms: { f: 1e-3, d: T },
  s: { f: 1, d: T },
  min: { f: 60, d: T },
  h: { f: 3600, d: T },
  N: { f: 1, d: [1, 1, -2] },
  kN: { f: 1e3, d: [1, 1, -2] },
  Pa: { f: 1, d: [-1, 1, -2] },
  kPa: { f: 1e3, d: [-1, 1, -2] },
  MPa: { f: 1e6, d: [-1, 1, -2] },
  J: { f: 1, d: [2, 1, -2] },
  kJ: { f: 1e3, d: [2, 1, -2] },
  W: { f: 1, d: [2, 1, -3] },
  kW: { f: 1e3, d: [2, 1, -3] },
};

/** Nazwane jednostki pochodne używane, gdy wynik nie ma „własnej” jednostki wyświetlania. */
const DERIVED: { name: string; d: Dim }[] = [
  { name: 'N', d: [1, 1, -2] },
  { name: 'Pa', d: [-1, 1, -2] },
  { name: 'J', d: [2, 1, -2] },
  { name: 'W', d: [2, 1, -3] },
];

/** Wartość: liczba w jednostkach SI, wymiar i „preferowana jednostka wyświetlania” (nazwa → wykładnik). */
export interface Val {
  v: number;
  d: Dim;
  p: Record<string, number>;
  /** część urojona (w tych samych jednostkach SI i z tą samą jednostką wyświetlania); brak = liczba rzeczywista */
  im?: number;
  /** element macierzy będący macierzą (macierz zagnieżdżona); wtedy v, d, p są bez znaczenia */
  nest?: Mat;
}

/** Macierz r×c (elementy wierszami); każdy element ma własny wymiar i jednostkę. */
export interface Mat {
  m: true;
  r: number;
  c: number;
  v: Val[];
}
export type Value = Val | Mat;
export const isMat = (x: Value): x is Mat => (x as Mat).m === true;
/** Wartość, która musi być liczbą (nie macierzą). */
export const scx = (x: Value): Val => {
  if (isMat(x) || x.nest) throw new MathError('Tu potrzebna jest liczba, a nie macierz');
  return x;
};
/** Liczba rzeczywista (bez części urojonej). */
export const sc = (x: Value): Val => {
  const v = scx(x);
  if (v.im) throw new MathError('Tu potrzebna jest liczba rzeczywista (bez części urojonej)');
  return v;
};
/** Wartość zespolona jako para; wartość z jednostką zostaje w SI. */
export const cOf = (x: Val): C => [x.v, x.im ?? 0];
/** Wartość z pary [re, im] o wymiarze i jednostce `like`; zerowa część urojona znika. */
export function fromC(z: C, like: { d: Dim; p: Record<string, number> }): Val {
  if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) throw new MathError('Wynik nie jest liczbą');
  return z[1] !== 0 ? { v: z[0], im: z[1], d: like.d, p: like.p } : { v: z[0], d: like.d, p: like.p };
}
/** Wartość jako element macierzy (macierz → element zagnieżdżony) i z powrotem. */
export const wrap = (x: Value): Val => (isMat(x) ? { v: NaN, d: NODIM, p: {}, nest: x } : x);
export const unwrap = (e: Val): Value => e.nest ?? e;
export const NESTERR = 'Działanie nie jest dostępne dla macierzy zagnieżdżonych';
/** Największa liczba elementów ciągu a,b..c. */
const MAX_SEQ = 10000;

const EPS = 1e-9;
export const sameDim = (a: Dim, b: Dim): boolean => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS && Math.abs(a[2] - b[2]) < EPS;
export const isScalar = (a: Dim): boolean => sameDim(a, NODIM);
export const addDim = (a: Dim, b: Dim, k = 1): Dim => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const scaleDim = (a: Dim, k: number): Dim => [a[0] * k, a[1] * k, a[2] * k];

const prefDim = (p: Record<string, number>): Dim => {
  let d: Dim = NODIM;
  for (const [n, e] of Object.entries(p)) d = addDim(d, UNITS[n].d, e);
  return d;
};
const prefFactor = (p: Record<string, number>): number => {
  let f = 1;
  for (const [n, e] of Object.entries(p)) f *= Math.pow(UNITS[n].f, e);
  return f;
};
export const mergePref = (a: Record<string, number>, b: Record<string, number>, k = 1): Record<string, number> => {
  const out = { ...a };
  for (const [n, e] of Object.entries(b)) {
    const v = (out[n] ?? 0) + k * e;
    if (Math.abs(v) < EPS) delete out[n];
    else out[n] = v;
  }
  return out;
};
export const scalePref = (a: Record<string, number>, k: number): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [n, e] of Object.entries(a)) if (Math.abs(e * k) > EPS) out[n] = e * k;
  return out;
};

export const scalar = (v: number): Val => ({ v, d: NODIM, p: {} });

// ------------------------------------------------------------------------------------------------
// Analiza wzoru
// ------------------------------------------------------------------------------------------------

export type Ast = AstK & { nid?: string };
type AstK =
  | { k: 'num'; v: number; im?: number }
  | { k: 'id'; name: string; ids: string[] }
  | { k: 'bin'; op: '+' | '-' | '*' | '/'; a: Ast; b: Ast }
  | { k: 'neg'; a: Ast }
  /** negacja logiczna ¬a: 1 dla zera, inaczej 0 */
  | { k: 'not'; a: Ast }
  /** porównanie (także łańcuch a<b≤c = (a<b)∧(b≤c)); `ops[i]` łączy `args[i]` i `args[i+1]` */
  | { k: 'cmp'; ops: { op: CmpOp; nid?: string }[]; args: Ast[] }
  | { k: 'lgc'; op: LogicOp; a: Ast; b: Ast }
  | { k: 'pow'; a: Ast; b: Ast }
  | { k: 'sqrt'; a: Ast; n?: Ast }
  | { k: 'idx'; a: Ast; idx: Ast[] }
  | { k: 'mat'; r: number; c: number; cells: Ast[] }
  | { k: 'range'; a: Ast; b?: Ast; c: Ast }
  | { k: 'det'; a: Ast }
  | { k: 'tr'; a: Ast }
  | { k: 'fact'; a: Ast }
  | { k: 'call'; name: string; ids: string[]; args: Ast[] }
  /** program: instrukcje drzewa zbudowanego z linii i ich poziomów */
  | { k: 'prog'; stmts: Stmt[] };

/** Cel przypisania lokalnego (a ← …, v[i] ← …) albo zmienna pętli for. */
interface Target {
  name: string;
  ids: string[];
  idx?: Ast[];
}
/** Instrukcja programu. */
export type Stmt = { nid?: string } & (
  | { s: 'expr'; e: Ast }
  | { s: 'set'; to: Target; e: Ast }
  | { s: 'if'; br: { kw: 'if' | 'elseif' | 'alsoif' | 'else'; cond?: Ast; body: Stmt[]; nid?: string }[] }
  | { s: 'while'; cond: Ast; body: Stmt[] }
  | { s: 'for'; v: Target; dom: Ast; body: Stmt[] }
  | { s: 'break' }
  | { s: 'continue' }
  | { s: 'return'; e?: Ast }
  | { s: 'try'; body: Stmt[]; onerr: Stmt[] }
  /** linie głębiej wcięte bez słowa otwierającego: wykonują się po kolei */
  | { s: 'block'; body: Stmt[] }
);

type TokK =
  | { k: 'num'; v: number; im?: number }
  | { k: 'id'; name: string; ids: string[] }
  | { k: 'op'; c: '+' | '-' | '*' | '/' }
  | { k: 'cmp'; c: CmpOp }
  | { k: 'lgc'; c: LogicOp | typeof NOT }
  | { k: 'assign' }
  | { k: 'kw'; c: ProgKw }
  | { k: 'larrow' }
  | { k: 'in' }
  | { k: 'grp'; ast: Ast; args?: Ast[] }
  | { k: 'sup'; ast: Ast }
  | { k: 'idx'; idx: Ast[] }
  | { k: 'comma' }
  | { k: 'range' }
  | { k: 'tr' }
  | { k: 'fact' };
/** Żeton z identyfikatorem węzła wzoru (do wskazania błędu). */
type Tok = TokK & { nid?: string };

interface IdRef {
  name: string;
  ids: string[];
  /** nazwa stoi tuż przed nawiasem: wywołanie funkcji (albo mnożenie, gdy to zmienna) */
  call?: boolean;
  /** to „i” albo „j” stojące tuż za liczbą: jednostka urojona */
  imag?: boolean;
  /** nazwa lokalna programu (cel ← albo zmienna pętli for): zawsze zmienna */
  local?: boolean;
}

const isDigit = (c: string): boolean => c.length === 1 && c >= '0' && c <= '9';
const isOpChar = (c: string): boolean => isBrk(c) || c === '+' || c === '-' || c === '*' || c === ':=' || c === ',' || c === '..' || c === 'ᵀ' || c === '!' || isCmp(c) || isLogic(c) || c === NOT || isProgCh(c);

/** Zamienia ciąg węzłów na żetony; zagnieżdżone struktury analizuje od razu. `seen` zbiera wszystkie nazwy (także przy błędzie). */
function lex(nodes: MathNode[], seen: IdRef[]): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < nodes.length) {
    const n = nodes[i];
    if (n.t === 'ch') {
      const c = brkOp(n.c);
      if (isDigit(c) || c === '.') {
        let txt = '';
        while (i < nodes.length) {
          const m = nodes[i];
          if (m.t === 'ch' && (isDigit(m.c) || m.c === '.')) {
            txt += m.c;
            i++;
          } else break;
        }
        if (txt === '.' || (txt.match(/\./g) ?? []).length > 1) throw new MathError('Niepoprawna liczba');
        // liczba z literą i albo j tuż za nią to jednostka urojona (2i); 2*i i 2 i to zwykłe mnożenie przez zmienną
        const u = nodes[i];
        const after = nodes[i + 1];
        if (u && u.t === 'ch' && (u.c === 'i' || u.c === 'j') && !(after && (after.t === 'sub' || (after.t === 'ch' && !isOpChar(after.c))))) {
          const ref = { name: u.c, ids: [u.id], imag: true };
          seen.push(ref);
          toks.push({ k: 'num', v: 0, im: parseFloat(txt), nid: n.id });
          i++;
        } else toks.push({ k: 'num', v: parseFloat(txt) });
      } else if (c === '+' || c === '-' || c === '*' || c === '/') {
        toks.push({ k: 'op', c, nid: n.id });
        i++;
      } else if (isCmp(c)) {
        toks.push({ k: 'cmp', c, nid: n.id });
        i++;
      } else if (isLogic(c) || c === NOT) {
        toks.push({ k: 'lgc', c: c as LogicOp | typeof NOT, nid: n.id });
        i++;
      } else if (isKw(c)) {
        toks.push({ k: 'kw', c, nid: n.id });
        i++;
      } else if (c === LARROW) {
        toks.push({ k: 'larrow', nid: n.id });
        i++;
      } else if (c === IN_OP) {
        toks.push({ k: 'in', nid: n.id });
        i++;
      } else if (c === ':=') {
        toks.push({ k: 'assign', nid: n.id });
        i++;
      } else if (c === ',') {
        toks.push({ k: 'comma', nid: n.id });
        i++;
      } else if (c === '..') {
        toks.push({ k: 'range', nid: n.id });
        i++;
      } else if (c === 'ᵀ') {
        toks.push({ k: 'tr', nid: n.id });
        i++;
      } else if (c === '!') {
        toks.push({ k: 'fact', nid: n.id });
        i++;
      } else {
        // nazwa: ciąg dowolnych znaków poza działaniami; pierwszy znak nie jest cyfrą
        let name = '';
        const ids: string[] = [];
        while (i < nodes.length) {
          const m = nodes[i];
          if (m.t === 'ch' && !isOpChar(m.c)) {
            name += m.c;
            ids.push(m.id);
            i++;
          } else break;
        }
        // indeks dolny należy do nazwy: x_1 to osobna zmienna
        if (i < nodes.length && nodes[i].t === 'sub') {
          const sub = nodes[i] as Extract<MathNode, { s: MathNode[][] }>;
          let txt = '';
          for (const m of sub.s[0]) {
            if (m.t !== 'ch') throw new MathError('Indeks dolny może zawierać tylko litery i cyfry', [sub.id]);
            txt += m.c;
            ids.push(m.id);
          }
          if (!txt) throw new MathError('Uzupełnij indeks dolny', [sub.id]);
          name += '_' + txt;
          i++;
        }
        const ref = { name, ids };
        seen.push(ref);
        toks.push({ k: 'id', ...ref });
      }
    } else {
      i++;
      if (n.t === 'sub') throw new MathError('Indeks dolny może stać tylko przy nazwie zmiennej', [n.id]);
      if (n.t === 'idx') {
        // indeksy oddzielone przecinkami: A[i,j]
        const parts: MathNode[][] = [[]];
        for (const m of n.s[0]) {
          if (m.t === 'ch' && m.c === ',') parts.push([]);
          else parts[parts.length - 1].push(m);
        }
        toks.push({ k: 'idx', nid: n.id, idx: parts.map((q) => parseSeq(q, seen, n.id)) });
      } else if (n.t === 'mat') toks.push({ k: 'grp', nid: n.id, ast: { k: 'mat', nid: n.id, r: n.r, c: n.c, cells: n.s.map((q) => parseSeq(q, seen, n.id)) } });
      else if (n.t === 'sup') toks.push({ k: 'sup', nid: n.id, ast: parseSeq(n.s[0], seen, n.id) });
      else if (n.t === 'paren') {
        const prev = toks[toks.length - 1];
        if (prev && prev.k === 'id') {
          // nazwa przed nawiasem: wywołanie funkcji, argumenty oddzielone przecinkami: f(x, y)
          seen[seen.length - 1].call = true;
          const parts: MathNode[][] = [[]];
          for (const m of n.s[0]) {
            if (m.t === 'ch' && m.c === ',') parts.push([]);
            else parts[parts.length - 1].push(m);
          }
          const args = parts.map((q) => parseSeq(q, seen, n.id));
          toks.push({ k: 'grp', nid: n.id, ast: args[0], args });
        } else toks.push({ k: 'grp', nid: n.id, ast: parseSeq(n.s[0], seen, n.id) });
      }
      else if (n.t === 'prog') toks.push({ k: 'grp', nid: n.id, ast: parseProg(n, seen) });
      else if (n.t === 'det') toks.push({ k: 'grp', nid: n.id, ast: { k: 'det', nid: n.id, a: parseSeq(n.s[0], seen, n.id) } });
      else if (n.t === 'sqrt') toks.push({ k: 'grp', nid: n.id, ast: { k: 'sqrt', nid: n.id, n: n.s[0].length ? parseSeq(n.s[0], seen, n.id) : undefined, a: parseSeq(n.s[1], seen, n.id) } });
      else toks.push({ k: 'grp', nid: n.id, ast: { k: 'bin', op: '/', nid: n.id, a: parseSeq(n.s[0], seen, n.id), b: parseSeq(n.s[1], seen, n.id) } });
    }
  }
  return toks;
}

class Parser {
  p = 0;
  /** identyfikator ostatnio odczytanego działania (jego brakujący operand to „puste pole”) */
  private ctx: string | undefined;
  constructor(private t: Tok[]) {}
  done(): boolean {
    return this.p >= this.t.length;
  }
  cur(): Tok | undefined {
    return this.t[this.p];
  }
  private miss(t?: Tok): MathError {
    const id = t?.nid ?? this.ctx;
    return new MathError('Uzupełnij puste pole', id ? [id] : []);
  }
  private peek(): Tok | undefined {
    return this.t[this.p];
  }
  private startsOperand(t: Tok | undefined): boolean {
    return !!t && (t.k === 'num' || t.k === 'id' || t.k === 'grp');
  }
  expr(): Ast {
    let a = this.term();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && (t.c === '+' || t.c === '-')) {
        this.p++;
        this.ctx = t.nid;
        this.noSign();
        a = { k: 'bin', op: t.c, nid: t.nid, a, b: this.term() };
      } else return a;
    }
  }
  /** Po działaniu dwuargumentowym nie może stać znak (a+-b): brakuje operandu. */
  private noSign(): void {
    const t = this.peek();
    if (t && t.k === 'op' && (t.c === '+' || t.c === '-')) throw this.miss(t);
  }
  private term(): Ast {
    let a = this.unary();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && (t.c === '*' || t.c === '/')) {
        this.p++;
        this.ctx = t.nid;
        a = { k: 'bin', op: t.c, nid: t.nid, a, b: this.unary() };
      } else if (this.startsOperand(t)) {
        // mnożenie domyślne: 2m, 3(a+b), (a)(b)
        a = { k: 'bin', op: '*', a, b: this.unary() };
      } else return a;
    }
  }
  private unary(): Ast {
    const t = this.peek();
    if (t && t.k === 'op' && t.c === '+') throw this.miss(t); // plus nie bywa znakiem liczby
    if (t && t.k === 'op' && t.c === '-') {
      this.p++;
      this.ctx = t.nid;
      this.noSign();
      return { k: 'neg', nid: t.nid, a: this.unary() };
    }
    return this.power();
  }
  /** Alternatywa  a ∨ b  (najniższy priorytet; ∧ wiąże mocniej). */
  private disj(): Ast {
    return this.logic('∨', () => this.conj());
  }
  private conj(): Ast {
    return this.logic('∧', () => this.neg());
  }
  private logic(op: LogicOp, operand: () => Ast): Ast {
    let a = operand();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'lgc' && t.c === op) {
        this.p++;
        this.ctx = t.nid;
        a = { k: 'lgc', op, nid: t.nid, a, b: operand() };
      } else return a;
    }
  }
  /** Negacja ¬a obejmuje porównanie (¬a<b to ¬(a<b)), tak jak „not” w językach programowania. */
  private neg(): Ast {
    const t = this.peek();
    if (t && t.k === 'lgc' && t.c === NOT) {
      this.p++;
      this.ctx = t.nid;
      return { k: 'not', nid: t.nid, a: this.neg() };
    }
    return this.cmpChain();
  }
  /** Porównania; łańcuch a < b ≤ c oznacza (a<b) ∧ (b≤c). */
  private cmpChain(): Ast {
    const first = this.expr();
    const ops: { op: CmpOp; nid?: string }[] = [];
    const args: Ast[] = [first];
    for (;;) {
      const t = this.peek();
      if (!t || t.k !== 'cmp') break;
      this.p++;
      this.ctx = t.nid;
      ops.push({ op: t.c, nid: t.nid });
      args.push(this.expr());
    }
    return ops.length ? { k: 'cmp', nid: ops[0].nid, ops, args } : first;
  }
  /** Wyrażenie najwyższego poziomu: zwykłe albo ciąg  a,b..c  /  a..c. */
  top(): Ast {
    const a = this.disj();
    const t = this.peek();
    if (t && t.k === 'comma') {
      this.p++;
      this.ctx = t.nid;
      const b = this.expr();
      const r = this.peek();
      if (!r || r.k !== 'range') throw new MathError('Ciąg a, b .. c wymaga „..” i granicy', t.nid ? [t.nid] : []);
      this.p++;
      this.ctx = r.nid;
      return { k: 'range', nid: r.nid, a, b, c: this.expr() };
    }
    if (t && t.k === 'range') {
      this.p++;
      this.ctx = t.nid;
      return { k: 'range', nid: t.nid, a, c: this.expr() };
    }
    return a;
  }
  private power(): Ast {
    let a = this.atom();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'sup') {
        this.p++;
        a = { k: 'pow', nid: t.nid, a, b: t.ast };
      } else if (t && t.k === 'idx') {
        this.p++;
        a = { k: 'idx', nid: t.nid, a, idx: t.idx };
      } else if (t && t.k === 'tr') {
        this.p++;
        a = { k: 'tr', nid: t.nid, a };
      } else if (t && t.k === 'fact') {
        this.p++;
        a = { k: 'fact', nid: t.nid, a };
      } else return a;
    }
  }
  private atom(): Ast {
    const t = this.peek();
    if (!t) throw this.miss();
    if (t.k === 'num') {
      this.p++;
      return { k: 'num', v: t.v, im: t.im };
    }
    if (t.k === 'id') {
      this.p++;
      const nx = this.peek();
      if (nx && nx.k === 'grp' && nx.args) {
        this.p++;
        return { k: 'call', nid: nx.nid, name: t.name, ids: t.ids, args: nx.args };
      }
      return { k: 'id', name: t.name, ids: t.ids };
    }
    if (t.k === 'grp') {
      this.p++;
      return t.ast;
    }
    throw this.miss(t);
  }
}

function parseTokens(toks: Tok[]): Ast {
  if (!toks.length) throw new MathError('Uzupełnij puste pole');
  const ps = new Parser(toks);
  const ast = ps.top();
  if (!ps.done()) {
    const t = ps.cur();
    throw new MathError('Nieoczekiwany znak we wzorze', t?.nid ? [t.nid] : []);
  }
  return ast;
}

function parseSeq(nodes: MathNode[], seen: IdRef[], owner?: string): Ast {
  const toks = lex(nodes, seen);
  const as = toks.find((t) => t.k === 'assign');
  if (as) throw new MathError('Przypisanie „:=” może stać tylko na najwyższym poziomie wzoru', as.nid ? [as.nid] : []);
  if (!toks.length) throw new MathError('Uzupełnij puste pole', owner ? [owner] : []);
  return parseTokens(toks);
}

// ---- programy ----

/** Przeanalizowana linia programu (przed złożeniem w drzewo instrukcji). */
interface Line {
  level: number;
  kw?: ProgKw;
  /** warunek / wartość po słowie kluczowym */
  e?: Ast;
  to?: Target;
  v?: Target;
  dom?: Ast;
  /** węzeł do wskazania błędu: słowo kluczowe albo znak ← */
  nid: string;
}

function parseTarget(toks: Tok[], err: string, nid: string): Target {
  const t0 = toks[0];
  const t1 = toks[1];
  if (toks.length === 1 && t0.k === 'id') return { name: t0.name, ids: t0.ids };
  if (toks.length === 2 && t0.k === 'id' && t1.k === 'idx') return { name: t0.name, ids: t0.ids, idx: t1.idx };
  throw new MathError(err, [nid]);
}

function parseLine(seq: MathNode[], level: number, owner: string, seen: IdRef[]): Line {
  const toks = lex(seq, seen);
  if (!toks.length) throw new MathError('Uzupełnij puste pole', [owner]);
  const as = toks.find((t) => t.k === 'assign');
  if (as) throw new MathError('Przypisanie „:=” nie może stać w programie – użyj „←”', as.nid ? [as.nid] : []);
  const t0 = toks[0];
  const rest = (from: number): Tok[] => toks.slice(from);
  const expr = (ts: Tok[], nid: string): Ast => {
    if (!ts.length) throw new MathError('Uzupełnij puste pole', [nid]);
    return parseTokens(ts);
  };
  if (t0.k === 'kw') {
    const nid = t0.nid!;
    const kw = t0.c;
    if (!KW_EXPR.includes(kw)) {
      if (toks.length > 1) throw new MathError(`Po „${kw}” nie może nic stać`, toks[1].nid ? [toks[1].nid!] : [nid]);
      return { level, kw, nid };
    }
    if (kw === 'for') {
      const ii = toks.findIndex((t) => t.k === 'in');
      if (ii < 0) throw new MathError('Pętla for ma zapis: for zmienna ∈ zakres', [nid]);
      const v = parseTarget(toks.slice(1, ii), 'Po „for” musi stać nazwa zmiennej pętli', nid);
      return { level, kw, nid, v, dom: expr(toks.slice(ii + 1), toks[ii].nid ?? nid) };
    }
    return { level, kw, nid, e: expr(rest(1), nid) };
  }
  const ai = toks.findIndex((t) => t.k === 'larrow');
  if (ai >= 0) {
    if (toks.filter((t) => t.k === 'larrow').length > 1) throw new MathError('Tylko jedno „←” w linii', [toks[ai].nid!]);
    const nid = toks[ai].nid!;
    const to = parseTarget(toks.slice(0, ai), 'Po lewej stronie „←” musi stać nazwa zmiennej albo element macierzy v[i]', nid);
    return { level, nid, to, e: expr(rest(ai + 1), nid) };
  }
  return { level, nid: owner, e: parseTokens(toks) };
}

/** Składa linie i ich poziomy w drzewo instrukcji. Blok słowa otwierającego to kolejne linie o większym poziomie. */
function buildStmts(lines: Line[]): Stmt[] {
  let i = 0;
  const bodyOf = (L: Line): Stmt[] => (i < lines.length && lines[i].level > L.level ? block(lines[i].level) : []);
  const block = (level: number): Stmt[] => {
    const out: Stmt[] = [];
    while (i < lines.length && lines[i].level >= level) {
      if (lines[i].level > level) {
        out.push({ s: 'block', body: block(lines[i].level) });
        continue;
      }
      const L = lines[i++];
      const nid = L.nid;
      switch (L.kw) {
        case undefined:
          out.push(L.to ? { s: 'set', nid, to: L.to, e: L.e! } : { s: 'expr', nid, e: L.e! });
          break;
        case 'if': {
          const br: Extract<Stmt, { s: 'if' }>['br'] = [{ kw: 'if', cond: L.e, body: bodyOf(L), nid }];
          let mode: 'elseif' | 'alsoif' | null = null;
          while (i < lines.length && lines[i].level === L.level) {
            const M = lines[i];
            if (M.kw !== 'elseif' && M.kw !== 'alsoif' && M.kw !== 'else') break;
            if (br[br.length - 1].kw === 'else') throw new MathError('Po „else” nie może być kolejnych gałęzi', [M.nid]);
            if (M.kw !== 'else') {
              if (mode && mode !== M.kw) throw new MathError('W jednym „if” nie wolno mieszać „else if” z „also if”', [M.nid]);
              mode = M.kw;
            }
            i++;
            br.push({ kw: M.kw, cond: M.e, body: bodyOf(M), nid: M.nid });
          }
          out.push({ s: 'if', nid, br });
          break;
        }
        case 'while':
          out.push({ s: 'while', nid, cond: L.e!, body: bodyOf(L) });
          break;
        case 'for':
          out.push({ s: 'for', nid, v: L.v!, dom: L.dom!, body: bodyOf(L) });
          break;
        case 'break':
        case 'continue':
          out.push({ s: L.kw, nid });
          break;
        case 'return':
          out.push({ s: 'return', nid, e: L.e });
          break;
        case 'try': {
          const body = bodyOf(L);
          const M = lines[i];
          if (!M || M.level !== L.level || M.kw !== 'onerror') throw new MathError('Po „try” musi następować „on error”', [nid]);
          i++;
          out.push({ s: 'try', nid, body, onerr: bodyOf(M) });
          break;
        }
        default:
          throw new MathError(L.kw === 'onerror' ? '„on error” musi stać po „try”' : `„${L.kw === 'elseif' ? 'else if' : L.kw === 'alsoif' ? 'also if' : 'else'}” musi następować po „if”`, [nid]);
      }
    }
    return out;
  };
  return block(0);
}

/** Nazwy lokalne programu: cele przypisań ← i zmienne pętli for. */
function collectLocals(stmts: Stmt[], out: Set<string>): void {
  for (const t of stmts) {
    if (t.s === 'set') out.add(t.to.name);
    else if (t.s === 'for') {
      out.add(t.v.name);
      collectLocals(t.body, out);
    } else if (t.s === 'if') t.br.forEach((b) => collectLocals(b.body, out));
    else if (t.s === 'while' || t.s === 'block') collectLocals(t.body, out);
    else if (t.s === 'try') {
      collectLocals(t.body, out);
      collectLocals(t.onerr, out);
    }
  }
}

/** Wyrażenia instrukcji (do przeglądania drzewa). */
function stmtExprs(t: Stmt, f: (a: Ast) => void, g: (b: Stmt[]) => void): void {
  if (t.s === 'expr') f(t.e);
  else if (t.s === 'set') {
    t.to.idx?.forEach(f);
    f(t.e);
  } else if (t.s === 'if')
    t.br.forEach((b) => {
      if (b.cond) f(b.cond);
      g(b.body);
    });
  else if (t.s === 'while') {
    f(t.cond);
    g(t.body);
  } else if (t.s === 'for') {
    f(t.dom);
    g(t.body);
  } else if (t.s === 'return') {
    if (t.e) f(t.e);
  } else if (t.s === 'try') {
    g(t.body);
    g(t.onerr);
  } else if (t.s === 'block') g(t.body);
}
export function walkStmts(stmts: Stmt[], f: (a: Ast) => void): void {
  for (const t of stmts) stmtExprs(t, f, (b) => walkStmts(b, f));
}

function parseProg(n: Extract<MathNode, { t: 'prog' }>, seen: IdRef[]): Ast {
  const start = seen.length;
  const lines = n.s.map((q, i) => parseLine(q, n.lv[i] ?? 0, n.id, seen));
  const stmts = buildStmts(lines);
  const locals = new Set<string>();
  collectLocals(stmts, locals);
  for (let k = start; k < seen.length; k++) if (locals.has(seen[k].name) && !seen[k].call) seen[k].local = true;
  return { k: 'prog', nid: n.id, stmts };
}

// ------------------------------------------------------------------------------------------------
// Obliczanie
// ------------------------------------------------------------------------------------------------

export type Env = Map<string, Value>;
export type IdKind = 'var' | 'unit' | 'undef' | 'fn' | 'im';

function resolve(name: string, env: Env): { kind: IdKind; val?: Value } {
  const v = env.get(name);
  if (v) return { kind: 'var', val: v };
  if (Object.prototype.hasOwnProperty.call(UNITS, name)) {
    const u = UNITS[name];
    return { kind: 'unit', val: { v: u.f, d: u.d, p: { [name]: 1 } } };
  }
  if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) return { kind: 'var', val: scalar(CONSTANTS[name].v) };
  return { kind: 'undef' };
}

/** Funkcja użytkownika: parametry, wzór i wartości zmiennych z chwili definicji (nazwy spoza nich bierze się z miejsca wywołania). */
interface FuncDef {
  params: string[];
  body: Ast;
  env: Env;
}
type FuncTable = Map<string, FuncDef>;
/** Tablica funkcji leży w środowisku pod zastrzeżonym kluczem, dzięki czemu kopie środowiska (pętle, wywołania) ją dziedziczą. */
const FKEY = '\0funcs';
const funcsOf = (env: Env): FuncTable => {
  let t = env.get(FKEY) as unknown as FuncTable | undefined;
  if (!t) {
    t = new Map();
    env.set(FKEY, t as unknown as Value);
  }
  return t;
};
let callDepth = 0;

export function checkNum(v: number): number {
  if (!Number.isFinite(v)) throw new MathError('Wynik nie jest liczbą rzeczywistą');
  return v;
}

export function powerV(a: Val, e: Val): Val {
  if (!isScalar(e.d)) throw new MathError('Wykładnik nie może mieć jednostki');
  if (e.im) {
    if (!isScalar(a.d)) throw new MathError('Zespolony wykładnik wymaga liczby bez jednostki');
    if (a.v === 0 && !a.im) throw new MathError('Zero do potęgi zespolonej');
    return fromC(cpow(cOf(a), cOf(e)), { d: NODIM, p: {} });
  }
  const x = e.v;
  if (!isScalar(a.d) && Math.abs(x) > 64) throw new MathError('Zbyt duży wykładnik');
  const like = { d: scaleDim(a.d, x), p: scalePref(a.p, x) };
  if (a.im || (a.v < 0 && !Number.isInteger(x))) {
    if (a.v === 0 && !a.im && x < 0) throw new MathError('Dzielenie przez zero');
    return fromC(cpow(cOf(a), [x, 0]), like);
  }
  return { v: checkNum(Math.pow(a.v, x)), ...like };
}

/** Działanie na dwóch liczbach (z jednostkami). */
function scalarBin(op: '+' | '-' | '*' | '/', x: Val, y: Val): Val {
  // macierze zagnieżdżone: działanie wykonuje się na zagnieżdżonych macierzach (np. mnożenie macierzowe)
  if (x.nest || y.nest) return wrap(binOp(op, unwrap(x), unwrap(y)));
  switch (op) {
    case '+':
    case '-': {
      // zero bez jednostki pasuje do dowolnej jednostki (np. [0; −10 kN])
      if (x.v === 0 && !x.im && isScalar(x.d) && !isScalar(y.d)) return op === '+' ? y : negV(y);
      if (y.v === 0 && !y.im && isScalar(y.d) && !isScalar(x.d)) return x;
      if (!sameDim(x.d, y.d)) throw new MathError('Niezgodne jednostki');
      const p = Object.keys(x.p).length && sameDim(prefDim(x.p), x.d) ? x.p : y.p;
      const sg = op === '+' ? 1 : -1;
      return fromC([checkNum(x.v + sg * y.v), checkNum((x.im ?? 0) + sg * (y.im ?? 0))], { d: x.d, p });
    }
    case '*':
      if (x.im || y.im) return fromC(cmul(cOf(x), cOf(y)), { d: addDim(x.d, y.d), p: mergePref(x.p, y.p) });
      return { v: checkNum(x.v * y.v), d: addDim(x.d, y.d), p: mergePref(x.p, y.p) };
    case '/':
      if (y.v === 0 && !y.im) throw new MathError('Dzielenie przez zero');
      if (x.im || y.im) return fromC(cdiv(cOf(x), cOf(y)), { d: addDim(x.d, y.d, -1), p: mergePref(x.p, y.p, -1) });
      return { v: checkNum(x.v / y.v), d: addDim(x.d, y.d, -1), p: mergePref(x.p, y.p, -1) };
  }
}

export const mkMat = (r: number, c: number, v: Val[]): Mat => {
  // zera bez jednostki dostają jednostkę pozostałych elementów, żeby macierz miała wspólną jednostkę
  const ref = v.find((e) => !e.nest && !(e.v === 0 && isScalar(e.d)));
  if (ref && !isScalar(ref.d)) for (let i = 0; i < v.length; i++) if (!v[i].nest && v[i].v === 0 && isScalar(v[i].d)) v[i] = { v: 0, d: ref.d, p: ref.p };
  return { m: true, r, c, v };
};

export function binOp(op: '+' | '-' | '*' | '/', x: Value, y: Value): Value {
  if (!isMat(x) && !isMat(y)) return scalarBin(op, x, y);
  switch (op) {
    case '+':
    case '-':
      if (!isMat(x) || !isMat(y)) throw new MathError('Dodawać i odejmować można tylko dwie macierze');
      if (x.r !== y.r || x.c !== y.c) throw new MathError('Macierze mają różne wymiary');
      return mkMat(x.r, x.c, x.v.map((e, i) => scalarBin(op, e, y.v[i])));
    case '*':
      if (isMat(x) && isMat(y)) {
        if (x.c !== y.r) throw new MathError('Niezgodne wymiary macierzy do mnożenia');
        const out: Val[] = [];
        for (let i = 0; i < x.r; i++)
          for (let j = 0; j < y.c; j++) {
            let acc: Val | null = null;
            for (let k = 0; k < x.c; k++) {
              const t = scalarBin('*', x.v[i * x.c + k], y.v[k * y.c + j]);
              acc = acc ? scalarBin('+', acc, t) : t;
            }
            out.push(acc!);
          }
        return mkMat(x.r, y.c, out);
      }
      if (isMat(x)) return mkMat(x.r, x.c, x.v.map((e) => scalarBin('*', e, y as Val)));
      return mkMat((y as Mat).r, (y as Mat).c, (y as Mat).v.map((e) => scalarBin('*', x as Val, e)));
    case '/':
      if (isMat(x) && !isMat(y)) return mkMat(x.r, x.c, x.v.map((e) => scalarBin('/', e, y)));
      throw new MathError('Nie można dzielić przez macierz');
  }
}

// ---- porównania i działania logiczne (wynik: 1 = prawda, 0 = fałsz) ----

const NESTCMP = 'Porównania i działania logiczne nie obsługują macierzy zagnieżdżonych';

/** Wartość logiczna: każda liczba różna od zera (także zespolona) to prawda. */
function truth(v: Val): boolean {
  if (v.nest) throw new MathError(NESTCMP);
  return v.v !== 0 || !!v.im;
}

/** Działanie na dwóch wartościach: dwie liczby, liczba i macierz albo dwie macierze (te same wymiary) – element po elemencie. */
function zip2(x: Value, y: Value, f: (a: Val, b: Val) => boolean): Value {
  const one = (a: Val, b: Val): Val => scalar(f(a, b) ? 1 : 0);
  if (!isMat(x) && !isMat(y)) return one(x, y);
  if (isMat(x) && isMat(y)) {
    if (x.r !== y.r || x.c !== y.c) throw new MathError('Macierze mają różne wymiary');
    return mkMat(x.r, x.c, x.v.map((e, i) => one(e, y.v[i])));
  }
  if (isMat(x)) return mkMat(x.r, x.c, x.v.map((e) => one(e, y as Val)));
  return mkMat((y as Mat).r, (y as Mat).c, (y as Mat).v.map((e) => one(x as Val, e)));
}

/** Porównanie dwóch liczb z jednostkami; „równe” z tolerancją względną 1e-12 (jak zerowanie szumu przy wyświetlaniu). */
function cmpVal(op: CmpOp, x: Val, y: Val): boolean {
  if (x.nest || y.nest) throw new MathError(NESTCMP);
  const d = scalarBin('-', x, y); // zgłasza „Niezgodne jednostki”; zero bez jednostki pasuje do dowolnej
  const scale = Math.max(Math.hypot(x.v, x.im ?? 0), Math.hypot(y.v, y.im ?? 0));
  const near = Math.hypot(d.v, d.im ?? 0) <= 1e-12 * scale;
  if (op === '==') return near;
  if (op === '≠') return !near;
  if (x.im || y.im) throw new MathError('Znaki < > ≤ ≥ wymagają liczb rzeczywistych');
  return op === '<' ? d.v < 0 && !near : op === '>' ? d.v > 0 && !near : op === '≤' ? d.v < 0 || near : d.v > 0 || near;
}

export const compareV = (op: CmpOp, x: Value, y: Value): Value => zip2(x, y, (a, b) => cmpVal(op, a, b));
export const logicV = (op: LogicOp, x: Value, y: Value): Value => zip2(x, y, (a, b) => (op === '∧' ? truth(a) && truth(b) : truth(a) || truth(b)));
export const notV = (x: Value): Value => (isMat(x) ? mkMat(x.r, x.c, x.v.map((e) => scalar(truth(e) ? 0 : 1))) : scalar(truth(x) ? 0 : 1));

/**
 * Eliminacja Gaussa–Jordana na liczbach zespolonych z wyborem elementu głównego (po module).
 * Zwraca wyznacznik i (gdy `wantInv`) macierz odwrotną; osobliwość oceniana po elemencie głównym względem największego elementu.
 */
function gaussC(m: Mat, wantInv: boolean): { det: C; inv: C[] | null; singular: boolean } {
  const n = m.r;
  const a: C[] = m.v.map(cOf);
  const amax = Math.max(...a.map(cabs), 1e-300);
  const inv: C[] = wantInv ? Array.from({ length: n * n }, (_, i): C => [Math.floor(i / n) === i % n ? 1 : 0, 0]) : [];
  let det: C = [1, 0];
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (cabs(a[r * n + col]) > cabs(a[piv * n + col])) piv = r;
    if (cabs(a[piv * n + col]) < 1e-11 * amax) return { det: [0, 0], inv: null, singular: true };
    if (piv !== col) {
      for (let k = 0; k < n; k++) {
        [a[col * n + k], a[piv * n + k]] = [a[piv * n + k], a[col * n + k]];
        if (wantInv) [inv[col * n + k], inv[piv * n + k]] = [inv[piv * n + k], inv[col * n + k]];
      }
      det = [-det[0], -det[1]];
    }
    const d = a[col * n + col];
    det = cmul(det, d);
    if (wantInv) {
      for (let k = 0; k < n; k++) {
        a[col * n + k] = cdiv(a[col * n + k], d);
        inv[col * n + k] = cdiv(inv[col * n + k], d);
      }
    }
    for (let r = wantInv ? 0 : col + 1; r < n; r++) {
      if (r === col) continue;
      const f = wantInv ? a[r * n + col] : cdiv(a[r * n + col], d);
      if (f[0] === 0 && f[1] === 0) continue;
      for (let k = wantInv ? 0 : col; k < n; k++) {
        a[r * n + k] = csub(a[r * n + k], cmul(f, a[col * n + k]));
        if (wantInv) inv[r * n + k] = csub(inv[r * n + k], cmul(f, inv[col * n + k]));
      }
    }
  }
  return { det, inv: wantInv ? inv : null, singular: false };
}

/** Odwrotność macierzy kwadratowej (elementy muszą mieć wspólny wymiar). */
export function invert(m: Mat): Mat {
  if (m.r !== m.c) throw new MathError('Odwracać można tylko macierz kwadratową');
  if (m.v.some((e) => e.nest)) throw new MathError(NESTERR);
  const n = m.r;
  const d0 = m.v[0].d;
  if (!m.v.every((e) => sameDim(e.d, d0))) throw new MathError('Odwracanie wymaga wspólnej jednostki wszystkich elementów');
  const g = gaussC(m, true);
  if (g.singular) throw new MathError('Macierz jest osobliwa');
  const like = { d: scaleDim(d0, -1), p: scalePref(m.v[0].p, -1) };
  return mkMat(
    n,
    n,
    g.inv!.map((z) => fromC(z, like)),
  );
}

export function power(a: Value, e: Value): Value {
  const ev = scx(e);
  if (!isMat(a)) return powerV(a, ev);
  if (ev.im) throw new MathError('Macierz można potęgować tylko wykładnikiem rzeczywistym');
  if (!isScalar(ev.d) || !Number.isInteger(ev.v)) throw new MathError('Macierz można potęgować tylko całkowitym wykładnikiem bez jednostki');
  if (a.r !== a.c) throw new MathError('Potęgować można tylko macierz kwadratową');
  const n = Math.abs(ev.v);
  if (n === 0 || n > 64) throw new MathError(n === 0 ? 'Wykładnik zero dla macierzy nie jest obsługiwany' : 'Zbyt duży wykładnik');
  const base = ev.v < 0 ? invert(a) : a;
  let acc: Value = base;
  for (let i = 1; i < n; i++) acc = binOp('*', acc, base);
  return acc;
}

/** Wskaźnik: liczba całkowita bez jednostki, od zera (jak ORIGIN = 0 w Mathcadzie). */
/** Początek numeracji macierzy: wartość zmiennej ORIGIN (domyślnie 0). */
export function originOf(env: Env): number {
  const o = env.get('ORIGIN');
  return o && !isMat(o) && Number.isInteger(o.v) ? o.v : 0;
}

/** Indeks podany przez użytkownika (liczony od ORIGIN) → pozycja 0.. w tablicy. */
export function toIndex(x: Value, env: Env): number {
  const v = sc(x);
  if (!isScalar(v.d) || !Number.isInteger(v.v)) throw new MathError('Indeks musi być liczbą całkowitą bez jednostki');
  const k = v.v - originOf(env);
  if (k < 0) throw new MathError('Indeks mniejszy niż ORIGIN');
  return k;
}

// ---- wykonanie programu ----

/** Sygnał przerwania przepływu: break, continue albo return (z wartością). */
interface Flow {
  kind: 'break' | 'continue' | 'return';
  val?: Value;
  nid?: string;
}
interface PState {
  last?: Value;
  steps: number;
}
/** Najwięcej instrukcji jednego programu (ochrona przed nieskończoną pętlą). */
const PROG_STEPS = 1_000_000;

function condTruth(e: Ast, env: Env): boolean {
  const v = evalAst(e, env);
  if (isMat(v)) throw new MathError('Warunek musi być liczbą, nie macierzą', e.nid ? [e.nid] : []);
  return truth(v);
}

function assignLocal(to: Target, val: Value, env: Env): void {
  env.set(to.name, to.idx ? setElement(env.get(to.name), to.idx, val, env) : val);
}

function execBlock(stmts: Stmt[], env: Env, st: PState): Flow | undefined {
  for (const t of stmts) {
    if (++st.steps > PROG_STEPS) throw new MathError('Przekroczono limit kroków programu (czy pętla nie jest nieskończona?)', t.nid ? [t.nid] : []);
    let f: Flow | undefined;
    try {
      f = execStmt(t, env, st);
    } catch (e) {
      if (e instanceof MathError && !e.ids.length && t.nid) e.ids = [t.nid];
      throw e;
    }
    if (f) return f;
  }
  return undefined;
}

function execStmt(t: Stmt, env: Env, st: PState): Flow | undefined {
  switch (t.s) {
    case 'expr':
      st.last = evalAst(t.e, env);
      return;
    case 'set': {
      const v = evalAst(t.e, env);
      assignLocal(t.to, v, env);
      st.last = v;
      return;
    }
    case 'if': {
      let done = false;
      for (const b of t.br) {
        const run = b.kw === 'else' ? !done : b.kw === 'elseif' ? !done && condTruth(b.cond!, env) : condTruth(b.cond!, env);
        if (!run) continue;
        done = true;
        const f = execBlock(b.body, env, st);
        if (f) return f;
      }
      return;
    }
    case 'while':
      while (condTruth(t.cond, env)) {
        const f = execBlock(t.body, env, st);
        if (f?.kind === 'break') break;
        if (f && f.kind !== 'continue') return f;
        if (++st.steps > PROG_STEPS) throw new MathError('Przekroczono limit kroków programu (czy pętla nie jest nieskończona?)', t.nid ? [t.nid] : []);
      }
      return;
    case 'for': {
      const d = evalAst(t.dom, env);
      // macierz: kolejne elementy kolumnami; liczba: jeden przebieg
      const items: Value[] = [];
      if (isMat(d)) for (let j = 0; j < d.c; j++) for (let i = 0; i < d.r; i++) items.push(unwrap(d.v[i * d.c + j]));
      else items.push(d);
      for (const it of items) {
        env.set(t.v.name, it);
        const f = execBlock(t.body, env, st);
        if (f?.kind === 'break') break;
        if (f && f.kind !== 'continue') return f;
      }
      return;
    }
    case 'break':
    case 'continue':
      return { kind: t.s, nid: t.nid };
    case 'return':
      return { kind: 'return', val: t.e ? evalAst(t.e, env) : st.last, nid: t.nid };
    case 'try':
      try {
        return execBlock(t.body, env, st);
      } catch (e) {
        if (!(e instanceof MathError)) throw e;
        return execBlock(t.onerr, env, st);
      }
    case 'block':
      return execBlock(t.body, env, st);
  }
}

/** Wykonuje program w lokalnej kopii środowiska; wartością jest `return` albo ostatnio obliczone wyrażenie. */
function runProg(a: Extract<Ast, { k: 'prog' }>, env: Env): Value {
  const st: PState = { steps: 0 };
  const f = execBlock(a.stmts, new Map(env), st);
  if (f && f.kind !== 'return') throw new MathError(`„${f.kind}” może stać tylko w pętli`, f.nid ? [f.nid] : []);
  const v = f ? f.val : st.last;
  if (!v) throw new MathError('Program nie zwraca wartości', a.nid ? [a.nid] : []);
  return v;
}

export function evalAst(a: Ast, env: Env): Value {
  try {
    return evalAst0(a, env);
  } catch (e) {
    // błąd oznaczamy w najgłębszym węźle, który ma identyfikator
    if (e instanceof MathError && !e.ids.length && a.nid) e.ids = [a.nid];
    throw e;
  }
}

/** Wyznacznik macierzy kwadratowej (elementy o wspólnym wymiarze); eliminacja Gaussa z wyborem elementu głównego. */
function determinant(m: Mat): Val {
  if (m.r !== m.c) throw new MathError('Wyznacznik wymaga macierzy kwadratowej');
  if (m.v.some((e) => e.nest)) throw new MathError(NESTERR);
  const n = m.r;
  const d0 = m.v[0].d;
  if (!m.v.every((e) => sameDim(e.d, d0))) throw new MathError('Wyznacznik wymaga wspólnej jednostki wszystkich elementów');
  // osobliwość oceniana po elemencie głównym względem największego elementu (nie po samym wyznaczniku):
  // macierz z blokiem jednostkowym i blokiem o dużych liczbach ma poprawny, ale „mały” wyznacznik
  const g = gaussC(m, false);
  return fromC(g.singular ? [0, 0] : g.det, { d: scaleDim(d0, n), p: scalePref(m.v[0].p, n) });
}

const negV = (e: Val): Val => (e.nest ? e : { ...e, v: -e.v, ...(e.im ? { im: -e.im } : {}) });

export function transpose(m: Mat): Mat {
  const out: Val[] = [];
  for (let j = 0; j < m.c; j++) for (let i = 0; i < m.r; i++) out.push(m.v[i * m.c + j]);
  return mkMat(m.c, m.r, out);
}

const zeroBase = (e: Val): Val => (e.nest ? scalar(0) : e);

/** Przypisanie elementu A[i,j] := x (albo v[i] := x); brakujące elementy macierzy są uzupełniane zerami. */
function setElement(cur: Value | undefined, idx: Ast[], x: Value, env: Env): Mat {
  const v = wrap(x);
  const ix = idx.map((q) => toIndex(evalAst(q, env), env));
  if (ix.length > 2) throw new MathError('Macierz ma tylko dwa wymiary');
  if (cur && !isMat(cur)) throw new MathError('Element można przypisać tylko do macierzy');
  let i: number;
  let j: number;
  if (ix.length === 1) {
    if (cur && cur.r > 1 && cur.c > 1) throw new MathError('Elementy macierzy wymagają dwóch indeksów');
    const row = !!cur && cur.r === 1 && cur.c > 1;
    i = row ? 0 : ix[0];
    j = row ? ix[0] : 0;
  } else [i, j] = ix;
  const nr = Math.max(cur ? cur.r : 0, i + 1);
  const nc = Math.max(cur ? cur.c : 0, j + 1);
  if (nr * nc > 100000) throw new MathError('Macierz jest za duża');
  const base = zeroBase(cur ? cur.v[0] : v);
  const out: Val[] = Array.from({ length: nr * nc }, () => ({ v: 0, d: base.d, p: base.p }));
  if (cur) for (let a = 0; a < cur.r; a++) for (let b = 0; b < cur.c; b++) out[a * nc + b] = cur.v[a * cur.c + b];
  out[i * nc + j] = v;
  return mkMat(nr, nc, out);
}

/** Nazwy użyte w wyrażeniu (bez nazw macierzy, które tylko stoją przed indeksem: w `X[e]` liczy się `e`, nie `X`). */
function freeNames(a: Ast, out: Set<string>): void {
  switch (a.k) {
    case 'id':
      out.add(a.name);
      return;
    case 'num':
      return;
    case 'neg':
    case 'not':
    case 'det':
    case 'tr':
    case 'fact':
      freeNames(a.a, out);
      return;
    case 'cmp':
      a.args.forEach((q) => freeNames(q, out));
      return;
    case 'prog':
      walkStmts(a.stmts, (q) => freeNames(q, out));
      return;
    case 'sqrt':
      if (a.n) freeNames(a.n, out);
      freeNames(a.a, out);
      return;
    case 'pow':
    case 'bin':
    case 'lgc':
      freeNames(a.a, out);
      freeNames(a.b, out);
      return;
    case 'mat':
      a.cells.forEach((c) => freeNames(c, out));
      return;
    case 'idx':
      if (a.a.k !== 'id') freeNames(a.a, out);
      a.idx.forEach((q) => freeNames(q, out));
      return;
    case 'range':
      freeNames(a.a, out);
      if (a.b) freeNames(a.b, out);
      freeNames(a.c, out);
      return;
    case 'call':
      a.args.forEach((q) => freeNames(q, out));
  }
}

/**
 * Definicja elementów w pętli po zmiennych zakresowych, np. M[i,j] := i + j albo K[n[e]+i, n[e]+j] := K[n[e]+i, n[e]+j] + J[e][i,j].
 * Zmienną zakresową jest każdy ciąg (wektor) użyty w indeksach po lewej stronie. Wzór liczony jest po kolei dla wszystkich
 * kombinacji wartości (jak zagnieżdżone pętle, pierwsza zmienna jest zewnętrzna), a każdy wynik trafia od razu do macierzy,
 * więc K po prawej stronie widzi już poprzednie przypisania (agregacja sum).
 * Zwraca null, gdy po lewej nie ma żadnego ciągu (wtedy działa zwykłe przypisanie elementu).
 */
function defineByRanges(name: string, idx: Ast[], rhs: Ast, env: Env): Mat | null {
  if (idx.length > 2) throw new MathError('Macierz ma tylko dwa wymiary');
  const names = new Set<string>();
  idx.forEach((q) => freeNames(q, names));
  const rng: { name: string; v: Mat }[] = [];
  for (const n of names) {
    const v = env.get(n);
    if (v && isMat(v) && (v.r === 1 || v.c === 1) && v.v.every((e) => !e.nest)) rng.push({ name: n, v });
  }
  if (!rng.length) return null;
  const cur = env.get(name);
  if (cur && !isMat(cur)) throw new MathError('Element można przypisać tylko do macierzy');
  const total = rng.reduce((a, r) => a * r.v.v.length, 1);
  if (total > 200000) throw new MathError('Zbyt wiele iteracji pętli po ciągach');
  const row = idx.length === 1 && !!cur && cur.r === 1 && cur.c > 1;
  if (idx.length === 1 && cur && cur.r > 1 && cur.c > 1) throw new MathError('Elementy macierzy wymagają dwóch indeksów');
  const saved = rng.map((r) => env.get(r.name));
  const had = cur !== undefined;
  let rows = cur ? cur.r : 0;
  let cols = cur ? cur.c : 0;
  let data: Val[] = cur ? cur.v.slice() : [];
  let work: Mat | null = cur ? mkMat(rows, cols, data) : null;
  const put = (i: number, j: number, v: Val): void => {
    if (i >= rows || j >= cols) {
      const nr = Math.max(rows, i + 1);
      const nc = Math.max(cols, j + 1);
      if (nr * nc > 100000) throw new MathError('Macierz jest za duża');
      const base = zeroBase(data[0] ?? v);
      const nd: Val[] = Array.from({ length: nr * nc }, () => ({ v: 0, d: base.d, p: base.p }));
      for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) nd[a * nc + b] = data[a * cols + b];
      data = nd;
      rows = nr;
      cols = nc;
      work = mkMat(rows, cols, data);
    }
    data[i * cols + j] = v;
    if (!work) work = mkMat(rows, cols, data);
    env.set(name, work);
  };
  try {
    for (let n = 0; n < total; n++) {
      let rest = n;
      for (let k = rng.length - 1; k >= 0; k--) {
        const len = rng[k].v.v.length;
        env.set(rng[k].name, rng[k].v.v[rest % len]);
        rest = Math.floor(rest / len);
      }
      const at = idx.map((q) => toIndex(evalAst(q, env), env));
      let x = evalAst(rhs, env);
      if (isMat(x)) x = { ...x, v: x.v.slice() }; // wartość zapisana w macierzy nie może dzielić tablicy z macierzą, którą aktualizujemy
      put(row ? 0 : at[0], row ? at[0] : idx.length === 2 ? at[1] : 0, wrap(x));
    }
  } finally {
    rng.forEach((r, k) => env.set(r.name, saved[k]!));
    if (cur) env.set(name, cur);
    else if (!had) env.delete(name);
  }
  return work;
}

/** Zmienne z wywołań root(f(x), x, …) w drzewie wzoru. */
function collectRootVars(a: Ast, out: Set<string>): void {
  switch (a.k) {
    case 'call':
      if (a.name === 'root' && a.args.length >= 2 && a.args[1].k === 'id') out.add(a.args[1].name);
      a.args.forEach((q) => collectRootVars(q, out));
      return;
    case 'neg':
    case 'not':
    case 'det':
    case 'tr':
    case 'fact':
      collectRootVars(a.a, out);
      return;
    case 'cmp':
      a.args.forEach((q) => collectRootVars(q, out));
      return;
    case 'prog':
      walkStmts(a.stmts, (q) => collectRootVars(q, out));
      return;
    case 'sqrt':
      if (a.n) collectRootVars(a.n, out);
      collectRootVars(a.a, out);
      return;
    case 'pow':
    case 'bin':
    case 'lgc':
      collectRootVars(a.a, out);
      collectRootVars(a.b, out);
      return;
    case 'mat':
      a.cells.forEach((c) => collectRootVars(c, out));
      return;
    case 'idx':
      collectRootVars(a.a, out);
      a.idx.forEach((q) => collectRootVars(q, out));
      return;
    case 'range':
      collectRootVars(a.a, out);
      if (a.b) collectRootVars(a.b, out);
      collectRootVars(a.c, out);
  }
}

/** Wywołanie f(a, b): argumenty liczone w bieżącym środowisku, wzór w środowisku definicji z parametrami. Nazwa zmiennej przed nawiasem = mnożenie. */
/** Nazwa przed nawiasem jest funkcją wbudowaną, o ile nie przesłania jej zmienna użytkownika. */
const isBuiltinCall = (name: string, env: Env): boolean => Object.prototype.hasOwnProperty.call(BUILTINS, name) && !env.has(name);

function evalCall(a: Extract<Ast, { k: 'call' }>, env: Env): Value {
  const def = funcsOf(env).get(a.name);
  if (!def) {
    const bi = isBuiltinCall(a.name, env) ? BUILTINS[a.name] : undefined;
    if (bi) {
      if (a.args.length < bi.min || a.args.length > bi.max) throw new MathError(`Liczba argumentów funkcji ${a.name}: ${bi.min === bi.max ? `wymagana ${bi.min}` : `od ${bi.min} do ${bi.max}`}, podano ${a.args.length}`, a.ids);
      const cx = { env, ids: a.ids };
      return bi.lazy ? bi.lazy(a.args, cx) : bi.fn!(a.args.map((q) => evalAst(q, env)), cx);
    }
    const r = resolve(a.name, env);
    if (r.val && a.args.length === 1) return binOp('*', r.val, evalAst(a.args[0], env));
    if (r.val) throw new MathError(`„${a.name}” nie jest funkcją`, a.ids);
    throw new MathError(`Niezdefiniowana funkcja: ${a.name}`, a.ids);
  }
  if (a.args.length !== def.params.length) throw new MathError(`Liczba argumentów funkcji ${a.name}: wymagana ${def.params.length}, podano ${a.args.length}`, a.ids);
  const vals = a.args.map((q) => evalAst(q, env));
  if (callDepth > 200) throw new MathError('Zbyt głęboka rekurencja funkcji', a.ids);
  const benv: Env = new Map(env);
  def.env.forEach((v, k) => benv.set(k, v));
  def.params.forEach((p, i) => benv.set(p, vals[i]));
  callDepth++;
  try {
    return evalAst(def.body, benv);
  } catch (e) {
    // błąd leży we wzorze funkcji (w innym polu): wskazujemy nazwę w miejscu wywołania
    if (e instanceof MathError && !/\(w funkcji /.test(e.message)) throw new MathError(`${e.message} (w funkcji ${a.name})`, a.ids);
    if (e instanceof MathError) throw new MathError(e.message, a.ids);
    throw e;
  } finally {
    callDepth--;
  }
}

function evalAst0(a: Ast, env: Env): Value {
  switch (a.k) {
    case 'det': {
      const x = evalAst(a.a, env);
      return isMat(x) ? determinant(x) : { v: Math.hypot(x.v, x.im ?? 0), d: x.d, p: x.p };
    }
    case 'tr': {
      const x = evalAst(a.a, env);
      return isMat(x) ? transpose(x) : x;
    }
    case 'fact': {
      const x = evalAst(a.a, env);
      const f = (v: Val): Val => {
        const r = sc(v);
        if (!isScalar(r.d)) throw new MathError('Silnia wymaga liczby bez jednostki');
        if (!Number.isInteger(r.v) || r.v < 0) throw new MathError('Silnia wymaga liczby całkowitej ≥ 0');
        if (r.v > 170) throw new MathError('Silnia jest za duża');
        let q = 1;
        for (let i = 2; i <= r.v; i++) q *= i;
        return scalar(q);
      };
      return isMat(x) ? mkMat(x.r, x.c, x.v.map(f)) : f(x);
    }
    case 'call':
      return evalCall(a, env);
    case 'num':
      return a.im ? { v: 0, im: a.im, d: NODIM, p: {} } : scalar(a.v);
    case 'id': {
      const r = resolve(a.name, env);
      if (!r.val) throw new MathError(`Niezdefiniowana nazwa: ${a.name}`, a.ids);
      return r.val;
    }
    case 'neg': {
      const x = evalAst(a.a, env);
      return isMat(x) ? mkMat(x.r, x.c, x.v.map(negV)) : negV(x);
    }
    case 'not':
      return notV(evalAst(a.a, env));
    case 'prog':
      return runProg(a, env);
    case 'lgc':
      return logicV(a.op, evalAst(a.a, env), evalAst(a.b, env));
    case 'cmp': {
      const vals = a.args.map((q) => evalAst(q, env));
      let acc: Value | null = null;
      a.ops.forEach((o, i) => {
        let r: Value;
        try {
          r = compareV(o.op, vals[i], vals[i + 1]);
        } catch (e) {
          if (e instanceof MathError && !e.ids.length && o.nid) e.ids = [o.nid];
          throw e;
        }
        acc = acc ? logicV('∧', acc, r) : r;
      });
      return acc!;
    }
    case 'pow':
      return power(evalAst(a.a, env), evalAst(a.b, env));
    case 'sqrt': {
      const x = scx(evalAst(a.a, env));
      const deg = sc(a.n ? evalAst(a.n, env) : scalar(2));
      if (!isScalar(deg.d)) throw new MathError('Stopień pierwiastka nie może mieć jednostki');
      const n = deg.v;
      if (n === 0) throw new MathError('Pierwiastek zerowego stopnia');
      if (x.v < 0 && !x.im && Number.isInteger(n) && n % 2 !== 0) {
        // pierwiastek nieparzystego stopnia z liczby ujemnej: wartość rzeczywista (jak dotąd)
        const r = powerV({ ...x, v: -x.v }, scalar(1 / n));
        return { ...r, v: -r.v };
      }
      // pierwiastek parzystego stopnia z liczby ujemnej i z liczby zespolonej: wartość główna
      return powerV(x, scalar(1 / n));
    }
    case 'bin':
      return binOp(a.op, evalAst(a.a, env), evalAst(a.b, env));
    case 'mat':
      return mkMat(
        a.r,
        a.c,
        a.cells.map((c) => wrap(evalAst(c, env))),
      );
    case 'idx': {
      const m = evalAst(a.a, env);
      if (!isMat(m)) throw new MathError('Indeks można dać tylko przy macierzy');
      // każdy indeks to liczba albo wektor liczb (np. ciąg 0..2): wynik to element albo podmacierz
      const lists = a.idx.map((q): { list: number[]; vec: boolean } => {
        const v = evalAst(q, env);
        return isMat(v) ? { list: v.v.map((e) => toIndex(e, env)), vec: true } : { list: [toIndex(v, env)], vec: false };
      });
      if (lists.length > 2) throw new MathError('Macierz ma tylko dwa wymiary');
      if (lists.length === 1) {
        if (m.c !== 1 && m.r !== 1) throw new MathError('Elementy macierzy wymagają dwóch indeksów');
        const out = lists[0].list.map((i) => {
          if (i >= m.v.length) throw new MathError('Indeks poza zakresem');
          return m.v[i];
        });
        if (!lists[0].vec) return unwrap(out[0]);
        return m.c === 1 ? mkMat(out.length, 1, out) : mkMat(1, out.length, out);
      }
      const [li, lj] = lists;
      const out: Val[] = [];
      for (const i of li.list)
        for (const j of lj.list) {
          if (i >= m.r || j >= m.c) throw new MathError('Indeks poza zakresem');
          out.push(m.v[i * m.c + j]);
        }
      return li.vec || lj.vec ? mkMat(li.list.length, lj.list.length, out) : unwrap(out[0]);
    }
    case 'range': {
      const first = sc(evalAst(a.a, env));
      const last = sc(evalAst(a.c, env));
      let step: number;
      if (a.b) {
        const second = sc(evalAst(a.b, env));
        if (!sameDim(first.d, second.d) || !sameDim(first.d, last.d)) throw new MathError('Niezgodne jednostki w ciągu');
        step = second.v - first.v;
        if (step === 0) throw new MathError('Różnica ciągu jest równa zero');
      } else {
        if (!isScalar(first.d) || !isScalar(last.d) || !Number.isInteger(first.v) || !Number.isInteger(last.v)) throw new MathError('Ciąg a..b wymaga liczb całkowitych bez jednostki');
        step = last.v >= first.v ? 1 : -1;
      }
      const span = (last.v - first.v) / step;
      if (span < -1e-9) throw new MathError('Granica leży po złej stronie ciągu');
      const n = Math.floor(span + 1e-9) + 1;
      if (n > MAX_SEQ) throw new MathError('Ciąg jest za długi');
      return mkMat(
        n,
        1,
        Array.from({ length: n }, (_, i) => ({ v: first.v + i * step, d: first.d, p: first.p })),
      );
    }
  }
}

// ------------------------------------------------------------------------------------------------
// Wyniki do wyświetlenia
// ------------------------------------------------------------------------------------------------

/** Macierz wyniku; komórka zagnieżdżona ma `nested` (jej wspólna jednostka jest w `unitNodes` komórki). */
export interface ResMat {
  r: number;
  c: number;
  cells: { num: NumView; unitNodes?: MathNode[]; nested?: ResMat }[];
}
/** Liczba do pokazania: część rzeczywista (mant, exp) i ewentualnie urojona (im); „2 + 3i”. */
export interface NumView {
  mant: string;
  exp?: number;
  im?: { mant: string; exp?: number; neg: boolean };
  /** liczba zespolona bez części rzeczywistej: pokazujemy samo „3i” */
  noRe?: boolean;
  /** nawias wokół liczby zespolonej (gdy za nią stoi jednostka) */
  paren?: boolean;
}
export interface ResultView {
  error?: string;
  /** węzły wzoru do zaznaczenia na czerwono (obiekt, w którym wystąpił błąd) */
  errIds?: string[];
  /** mantysa i (opcjonalnie) wykładnik potęgi dziesięciu; dla liczby zespolonej także część urojona */
  num?: NumView;
  /** jednostka do pokazania (po ewentualnej korekcie) jako edytowalny zapis; brak dla wyniku bez jednostki */
  unitNodes?: MathNode[];
  /** rodzaje nazw w jednostce (do kolorowania błędów) */
  unitKinds?: Map<string, IdKind>;
  /** wynik będący macierzą: elementy wierszami (wspólna jednostka, jeśli jest, leży w `unitNodes`) */
  mat?: ResMat;
}

const trimZeros = (s: string): string => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
/** Znak minus typograficzny; separator dziesiętny to kropka (przecinek zarezerwowany dla argumentów funkcji). */
export const polishNum = (s: string): string => s.replace('-', '−');

/** Wartość (jedna liczba, ewentualnie zespolona) podzielona przez mnożnik jednostki. */
function fmtVal(v: Val, factor: number, prec: number, paren = false): NumView {
  if (!v.im) return formatNumber(v.v / factor, prec);
  const saved = FMT;
  if (saved.notation === 'percent') FMT = { ...saved, notation: 'decimal' };
  try {
    return fmtComplex(v, factor, prec, paren);
  } finally {
    FMT = saved;
  }
}

function fmtComplex(v: Val, factor: number, prec: number, paren: boolean): NumView {
  let re = v.v / factor;
  let im = v.im! / factor;
  const big = Math.max(Math.abs(re), Math.abs(im));
  // składowa o wiele rzędów mniejsza od drugiej to szum numeryczny (exp(iπ) = −1, a nie −1 + 1,2·10⁻¹⁶ i)
  if (Math.abs(re) < 1e-12 * big) re = 0;
  if (Math.abs(im) < 1e-12 * big) im = 0;
  if (im === 0) return formatNumber(re, prec);
  const i = formatNumber(Math.abs(im), prec);
  const head = re === 0 ? { mant: '' } : formatNumber(re, prec);
  return { ...head, im: { ...i, neg: im < 0 }, noRe: re === 0, paren: paren && re !== 0 };
}

/** Sposób zapisu liczb w wynikach. */


export interface NumFmt {
  notation: Notation;
  /** pokazuj końcowe zera (1.500 zamiast 1.5) */
  zeros: boolean;
}
/** Format obowiązujący przy obliczaniu bieżącego pola (ustawiany w evalSheet). */
let FMT: NumFmt = { notation: 'decimal', zeros: false };
/** Zakres, w którym zapis „ogólny” pozostaje dziesiętny: 0,001 ≤ |x| ≤ 1000. */
const GEN_LO = 1e-3;
const GEN_HI = 1e3;

export function formatNumber(x: number, prec: number): { mant: string; exp?: number } {
  const { notation, zeros } = FMT;
  const rnd = (v: number, p: number): string => {
    // zaokrąglenie „po ludzku”: 1.2345 → 1.235 mimo reprezentacji binarnej
    const k = Math.pow(10, p);
    const sc2 = Number((v * k).toPrecision(14));
    return Number.isFinite(sc2) && Math.abs(sc2) < 1e15 ? (Math.round(Math.abs(sc2)) * Math.sign(sc2) / k).toFixed(p) : v.toFixed(p);
  };
  const fix = (v: number, p: number): string => (zeros ? rnd(v, p) : trimZeros(rnd(v, p)));
  let r = Number(x.toPrecision(12));
  if (Object.is(r, -0)) r = 0;
  if (r === 0) return { mant: polishNum(zeros && prec > 0 && notation !== 'scientific' && notation !== 'engineering' ? (0).toFixed(prec) : '0') + (notation === 'percent' ? '%' : '') };
  if (notation === 'percent') {
    const pv = r * 100;
    if (Math.abs(pv) < 1e15) return { mant: polishNum(fix(pv, prec)) + '%' };
    return { mant: polishNum(fix(pv, prec)) + '%' };
  }
  const abs = Math.abs(r);
  const tiny = abs < 0.5 * Math.pow(10, -prec);
  let sci: boolean;
  if (notation === 'scientific' || notation === 'engineering') sci = true;
  else if (notation === 'general') sci = abs > GEN_HI * (1 + 1e-12) || abs < GEN_LO * (1 - 1e-12) || tiny;
  else sci = abs >= 1e15 || tiny;
  if (!sci) return { mant: polishNum(fix(r, prec)) };
  const digits = zeros ? prec : Math.max(prec, 1);
  let exp = Math.floor(Math.log10(abs));
  if (notation === 'engineering') exp = Math.floor(exp / 3) * 3;
  let mant = r / Math.pow(10, exp);
  let txt = fix(mant, digits);
  const lim = notation === 'engineering' ? 1000 : 10;
  if (Math.abs(Number(txt)) >= lim) {
    exp += notation === 'engineering' ? 3 : 1;
    mant = r / Math.pow(10, exp);
    txt = fix(mant, digits);
  }
  // przy poprawce na zaokrąglenie log10 mógł się pomylić o 1 w dół (np. 0.1 → 10^-1)
  if (Math.abs(Number(txt)) < 1 && notation !== 'engineering') {
    exp -= 1;
    mant = r / Math.pow(10, exp);
    txt = fix(mant, digits);
  }
  return { mant: polishNum(txt), exp };
}

/** Jednostka SI dla wymiaru: nazwana pochodna (N, Pa, J, W) albo iloczyn m, kg, s. */
function siUnit(d: Dim): Record<string, number> {
  for (const n of DERIVED) if (sameDim(n.d, d)) return { [n.name]: 1 };
  const out: Record<string, number> = {};
  if (Math.abs(d[0]) > EPS) out.m = d[0];
  if (Math.abs(d[1]) > EPS) out.kg = d[1];
  if (Math.abs(d[2]) > EPS) out.s = d[2];
  return out;
}

/**
 * Upraszcza jednostkę wyniku: jednostki tej samej wielkości (np. m i cm) łączy w pierwszą napotkaną,
 * więc 2m·100cm daje m², a nie m·cm.
 */
function simplifyPref(p: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  const first: Record<string, string> = {};
  for (const [n, e] of Object.entries(p)) {
    const d = UNITS[n].d;
    const single = d.filter((x) => Math.abs(x) > EPS).length === 1 && d.some((x) => x === 1);
    const key = single ? d.join(',') : n;
    const target = (first[key] ??= n);
    out[target] = (out[target] ?? 0) + e;
  }
  for (const n of Object.keys(out)) if (Math.abs(out[n]) < EPS) delete out[n];
  return out;
}

/** Jednostka dobierana automatycznie dla wartości: wykładniki nazw i mnożnik do SI. */
function autoUnit(val: Val): { exps: Record<string, number>; factor: number } {
  const simp = simplifyPref(val.p);
  const usePref = Object.keys(simp).length > 0 && sameDim(prefDim(simp), val.d);
  const exps = usePref ? simp : siUnit(val.d);
  return { exps, factor: usePref ? prefFactor(exps) : 1 };
}

// ---- zapis jednostki jako węzły (edytowalny ciąg) ----

const chNode = (c: string): MathNode => ({ id: newId(), t: 'ch', c });
const numNodes = (x: number): MathNode[] => [...String(Number(x.toFixed(6)))].map(chNode);

/** Buduje zapis jednostki z wykładników: kg*m/s^2 jako ułamek, m^2 jako potęga. */
export function unitNodesFromExps(exps: Record<string, number>): MathNode[] {
  const pos = Object.entries(exps).filter(([, e]) => e > EPS);
  const neg = Object.entries(exps).filter(([, e]) => e < -EPS);
  const prod = (list: [string, number][]): MathNode[] => {
    const out: MathNode[] = [];
    list.forEach(([n, e], i) => {
      if (i) out.push(chNode('*'));
      for (const c of n) out.push(chNode(c));
      const k = Math.abs(e);
      if (Math.abs(k - 1) > EPS) out.push({ id: newId(), t: 'sup', s: [numNodes(k)] });
    });
    return out;
  };
  if (!neg.length) return prod(pos);
  return [{ id: newId(), t: 'frac', s: [pos.length ? prod(pos) : [chNode('1')], prod(neg)] }];
}

/** Czy zapis zawiera na najwyższym poziomie dodawanie/odejmowanie (wtedy przy łączeniu trzeba go ująć w nawias). */
const hasAddSub = (n: MathNode[]): boolean => n.some((x) => x.t === 'ch' && (brkOp(x.c) === '+' || brkOp(x.c) === '-'));

/**
 * Dopasowuje jednostkę wpisaną przez użytkownika do wyniku: gdy wymiar się nie zgadza, z przodu dopisuje brakujące
 * składniki (np. wynik w m², użytkownik wpisał mm → m*mm). Zwraca poprawiony zapis i mnożnik do SI.
 */
function fitUnit(val: Val, user: MathNode[]): { nodes: MathNode[]; factor: number; kinds: Map<string, IdKind> } {
  const kinds = new Map<string, IdKind>();
  const seen: IdRef[] = [];
  const ast = parseSeq(user, seen);
  for (const ref of seen) ref.ids.forEach((id) => kinds.set(id, resolve(ref.name, new Map()).kind));
  const bad = seen.find((r) => resolve(r.name, new Map()).kind !== 'unit');
  if (bad) throw new UnitError(`Nieznana jednostka: ${bad.name}`, kinds);
  let u = sc(evalAst(ast, new Map()));
  let nodes = user;
  if (!sameDim(u.d, val.d)) {
    const missing = addDim(val.d, u.d, -1);
    const prefix = unitNodesFromExps(siUnit(missing));
    nodes = [...prefix, chNode('*'), ...(hasAddSub(user) ? [{ id: newId(), t: 'paren', s: [user] } as MathNode] : user)];
    const seen2: IdRef[] = [];
    u = sc(evalAst(parseSeq(nodes, seen2), new Map()));
    kinds.clear();
    for (const ref of seen2) ref.ids.forEach((id) => kinds.set(id, 'unit'));
  }
  if (u.v === 0) throw new UnitError('Jednostka równa zero', kinds);
  return { nodes: cloneKeep(nodes), factor: u.v, kinds };
}

/** Węzły zostają te same (id), by mapa rodzajów dalej pasowała. */
const cloneKeep = (n: MathNode[]): MathNode[] => n;

class UnitError extends MathError {
  constructor(
    msg: string,
    public kinds: Map<string, IdKind>,
  ) {
    super(msg);
  }
}

export function formatValue(val: Value, prec: number, user?: MathNode[] | null): ResultView {
  if (isMat(val)) return formatMat(val, prec, user);
  if (isScalar(val.d)) return { num: fmtVal(val, 1, prec) };
  if (user && user.length) {
    try {
      const f = fitUnit(val, user);
      return { num: fmtVal(val, f.factor, prec, true), unitNodes: f.nodes, unitKinds: f.kinds };
    } catch (e) {
      if (e instanceof UnitError) return { error: e.message, unitNodes: user, unitKinds: e.kinds };
      if (e instanceof MathError) return { error: `Jednostka: ${e.message}`, unitNodes: user };
      throw e;
    }
  }
  const a = autoUnit(val);
  return { num: fmtVal(val, a.factor, prec, true), unitNodes: unitNodesFromExps(a.exps) };
}

/**
 * Macierz: gdy wszystkie elementy mają wspólny wymiar, jednostka stoi raz za macierzą (i można ją edytować jak przy liczbie);
 * w przeciwnym razie każdy element ma własną jednostkę.
 */
function formatMat(m: Mat, prec: number, user?: MathNode[] | null): ResultView {
  const base = m.v[0];
  if (m.v.some((e) => e.nest)) {
    return {
      mat: {
        r: m.r,
        c: m.c,
        cells: m.v.map((e) => {
          if (e.nest) {
            const f = formatMat(e.nest, prec);
            if (f.error || !f.mat) throw new MathError(f.error ?? 'Błąd formatowania');
            return { num: { mant: '' }, nested: f.mat, unitNodes: f.unitNodes };
          }
          if (isScalar(e.d)) return { num: fmtVal(e, 1, prec) };
          const a = autoUnit(e);
          return { num: fmtVal(e, a.factor, prec, true), unitNodes: unitNodesFromExps(a.exps) };
        }),
      },
    };
  }
  if (m.v.every((e) => sameDim(e.d, base.d))) {
    if (isScalar(base.d)) return { mat: { r: m.r, c: m.c, cells: m.v.map((e) => ({ num: fmtVal(e, 1, prec) })) } };
    let factor: number;
    let unitNodes: MathNode[];
    let unitKinds: Map<string, IdKind> | undefined;
    if (user && user.length) {
      try {
        const f = fitUnit(base, user);
        factor = f.factor;
        unitNodes = f.nodes;
        unitKinds = f.kinds;
      } catch (e) {
        if (e instanceof UnitError) return { error: e.message, unitNodes: user, unitKinds: e.kinds };
        if (e instanceof MathError) return { error: `Jednostka: ${e.message}`, unitNodes: user };
        throw e;
      }
    } else {
      const a = autoUnit(base);
      factor = a.factor;
      unitNodes = unitNodesFromExps(a.exps);
    }
    return { mat: { r: m.r, c: m.c, cells: m.v.map((e) => ({ num: fmtVal(e, factor, prec) })) }, unitNodes, unitKinds };
  }
  return {
    mat: {
      r: m.r,
      c: m.c,
      cells: m.v.map((e) => {
        if (isScalar(e.d)) return { num: fmtVal(e, 1, prec) };
        const a = autoUnit(e);
        return { num: fmtVal(e, a.factor, prec, true), unitNodes: unitNodesFromExps(a.exps) };
      }),
    },
  };
}

// ------------------------------------------------------------------------------------------------
// Arkusz
// ------------------------------------------------------------------------------------------------

export interface RegionEval {
  /** rodzaj każdej nazwy we wzorze (identyfikator znaku → zmienna / jednostka / niezdefiniowana) */
  kinds: Map<string, IdKind>;
  /** wynik (gdy region ma wynik do pokazania albo błąd); undefined = pusty wzór */
  res?: ResultView;
}

/** Wylicza wszystkie pola matematyczne: od góry do dołu, w wierszu od lewej do prawej. */
export function evalSheet(data: SheetData): Map<string, RegionEval> {
  const out = new Map<string, RegionEval>();
  const env: Env = new Map();
  env.set('ORIGIN', scalar(0));
  const maths = data.regions.filter((r): r is Region => r.kind === 'math' && r.body.length > 0);
  maths.sort((a, b) => a.y - b.y || a.x - b.x);
  for (const r of maths) {
    FMT = { notation: r.notation ?? data.options.notation, zeros: r.zeros ?? data.options.zeros };
    out.set(r.id, evalRegion(r, env, r.precision ?? data.options.precision));
  }
  FMT = { notation: 'decimal', zeros: false };
  return out;
}

function evalRegion(r: Region, env: Env, prec: number): RegionEval {
  const kinds = new Map<string, IdKind>();
  const seen: IdRef[] = [];
  const mark = (ref: IdRef, kind: IdKind) => ref.ids.forEach((id) => kinds.set(id, kind));
  let res: ResultView | undefined;
  let lhs: IdRef | null = null;
  let lhsIdx: Ast[] | null = null;
  /** przypisanie zestawu zmiennych [a b; c d] := wyrażenie */
  let lhsMat: { r: number; c: number; names: { name: string; ids: string[] }[] } | null = null;
  /** definicja funkcji f(x, y) := …: nazwa i parametry */
  let fdef: { head: IdRef; params: IdRef[] } | null = null;
  /** zmienne, względem których szukany jest pierwiastek root(f(x), x, …): mogą być jeszcze niezdefiniowane */
  const rootVars = new Set<string>();
  const kindOf = (ref: IdRef): IdKind => {
    if (ref.imag) return 'im';
    if (ref.local) return 'var';
    if (ref.call && !(fdef && fdef.params.some((q) => q.name === ref.name)) && !funcsOf(env).has(ref.name) && isBuiltinCall(ref.name, env)) return 'fn';
    if (rootVars.has(ref.name) && !(ref.call) && resolve(ref.name, env).kind === 'undef') return 'var';
    if (fdef) {
      // we wzorze funkcji parametry są zmiennymi, a brak definicji reszty nazw wyjdzie dopiero przy wywołaniu
      if (ref === fdef.head || fdef.params.some((q) => q.name === ref.name)) return 'var';
      const k = resolve(ref.name, env).kind;
      return k === 'undef' || (ref.call && funcsOf(env).has(ref.name)) ? 'var' : k;
    }
    if (ref.call && funcsOf(env).has(ref.name)) return 'var';
    return resolve(ref.name, env).kind;
  };
  try {
    const toks = lex(r.body, seen);
    const ai = toks.findIndex((t) => t.k === 'assign');
    let rhs = toks;
    if (ai >= 0) {
      if (toks.filter((t) => t.k === 'assign').length > 1) throw new MathError('Tylko jedno przypisanie „:=” we wzorze');
      const left = toks.slice(0, ai);
      const l0 = left[0];
      const l1 = left[1];
      if (left.length === 1 && l0.k === 'id') lhs = l0;
      else if (left.length === 1 && l0.k === 'grp' && l0.ast.k === 'mat') {
        const names: { name: string; ids: string[] }[] = [];
        for (const q of l0.ast.cells) {
          if (q.k !== 'id') throw new MathError('W macierzy po lewej stronie „:=” mogą stać tylko nazwy zmiennych', l0.nid ? [l0.nid] : []);
          if (names.some((x) => x.name === q.name)) throw new MathError(`Nazwa ${q.name} powtarza się`, q.ids);
          names.push({ name: q.name, ids: q.ids });
        }
        lhsMat = { r: l0.ast.r, c: l0.ast.c, names };
      } else if (left.length === 2 && l0.k === 'id' && l1.k === 'idx') {
        lhs = l0;
        lhsIdx = l1.idx;
      } else if (left.length === 2 && l0.k === 'id' && l1.k === 'grp' && l1.args) {
        // definicja funkcji: f(x, y) := wzór
        const params: IdRef[] = [];
        for (const q of l1.args) {
          if (q.k !== 'id') throw new MathError('Parametrami funkcji mogą być tylko nazwy zmiennych', l1.nid ? [l1.nid] : []);
          if (params.some((p0) => p0.name === q.name)) throw new MathError(`Parametr ${q.name} powtarza się`, q.ids);
          params.push(q);
        }
        fdef = { head: seen.find((x) => x.ids[0] === l0.ids[0]) ?? l0, params };
        lhs = l0;
      } else throw new MathError('Po lewej stronie „:=” musi stać nazwa zmiennej, element macierzy A[i,j] albo funkcja f(x)', toks[ai].nid ? [toks[ai].nid!] : []);
      rhs = toks.slice(ai + 1);
    }
    const ast = parseTokens(rhs);
    collectRootVars(ast, rootVars);
    // rodzaje nazw (stan przed przypisaniem: dzięki temu A := A + 1 działa)
    const isMatName = (ref: IdRef): boolean => !!lhsMat && lhsMat.names.some((x) => x.ids[0] === ref.ids[0]);
    for (const ref of seen) if (ref !== lhs && ref !== fdef?.head && !isMatName(ref)) mark(ref, kindOf(ref));
    if (lhs) mark(lhs, 'var');
    if (lhsMat) for (const x of lhsMat.names) x.ids.forEach((id) => kinds.set(id, 'var'));
    if (fdef) {
      funcsOf(env).set(fdef.head.name, { params: fdef.params.map((q) => q.name), body: ast, env: new Map(env) });
      return { kinds, res: undefined };
    }
    if (lhsMat) {
      const v = evalAst(ast, env);
      const mm = isMat(v) ? v : mkMat(1, 1, [v]);
      if (mm.r !== lhsMat.r || mm.c !== lhsMat.c) throw new MathError(`Wymiary się nie zgadzają: po lewej ${lhsMat.r}×${lhsMat.c}, wynik ma ${mm.r}×${mm.c}`);
      lhsMat.names.forEach((x, k) => env.set(x.name, mm.v[k].nest ?? mm.v[k]));
      if (r.result) res = formatValue(v, prec, r.unit);
      return { kinds, res };
    }
    let val: Value;
    const byRange = lhs && lhsIdx ? defineByRanges(lhs.name, lhsIdx, ast, env) : null;
    if (byRange) val = byRange;
    else {
      val = evalAst(ast, env);
      if (lhs && lhsIdx) val = setElement(env.get(lhs.name), lhsIdx, val, env);
    }
    if (lhs) env.set(lhs.name, val);
    if (r.result) res = formatValue(val, prec, r.unit);
  } catch (e) {
    for (const ref of seen) if (!kinds.has(ref.ids[0])) mark(ref, ref === lhs || (!!lhsMat && lhsMat.names.some((x) => x.ids[0] === ref.ids[0])) ? 'var' : kindOf(ref));
    if (!(e instanceof MathError)) throw e;
    res = { error: e.message, errIds: e.ids };
  }
  return { kinds, res };
}
