/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Edycja wzorów (WYSIWYG): czyste funkcje zmieniające drzewo węzłów i położenie kursora.
 *
 * Kursor to ścieżka do ciągu węzłów (pary: numer węzła, numer ciągu potomnego), pozycja w tym ciągu i opcjonalna
 * druga strona zaznaczenia (`anchor`) – zaznaczenie zawsze mieści się w jednym ciągu. `res` oznacza kursor za wynikiem
 * (pokazanym po „=”).
 */

import { newId, STRUCT_SEQS, MAT_MAX, isBrk, brkOp, BRK, EQ, NOT, isCmp, isLogic, isKw, isProgCh, KW_OPEN, KW_EXPR, LARROW, IN_OP, PROG_MAX_LINES, PROG_MAX_LEVEL } from './Worksheet.ts';
import type { CmpOp, LogicOp, ProgKw } from './Worksheet.ts';
import type { MathNode, StructKind } from './Worksheet.ts';

export interface Caret {
  path: number[];
  i: number;
  anchor: number | null;
  res: boolean;
  /** edycja symbolu działania: edytowany jest węzeł o numerze `i` (+, −, ·) */
  op?: boolean;
  /** przy edycji nawiasu / kreski wyznacznika: która strona jest aktywna (0 = lewa, 1 = prawa) */
  side?: 0 | 1;
  /** zaznaczenie komórek macierzy: od komórki `a` do komórki, w której stoi kursor (ta sama macierz) */
  cells?: { a: number };
  /** w programie: kursor stoi w szczelinie między szarymi kreskami po prawej linii (na końcu linii); wartość to poziom, na którym powstanie następna linia */
  lvl?: number;
  /**
   * w programie: lewa podwójna kreska bloku zaczynającego się w linii `path`.
   * 1 = kursor stoi tuż przed kreską (bez zaznaczenia), 2 = kreska zaznaczona (mruga, kursora nie widać); dalej jest wnętrze bloku.
   */
  blk?: 1 | 2;
  /** w programie: zaznaczone linie od `a` do linii z kursorem (przeciągnięcie myszą), rozszerzone o bloki instrukcji */
  lines?: { a: number };
}

/** Edytowany wzór: ciało, flaga wyniku i kursor. */
export interface Ed {
  body: MathNode[];
  result: boolean;
  caret: Caret;
}

export interface Pos {
  path: number[];
  i: number;
}

/** Klucz ciągu w DOM: korzeń „r” (wzór) albo „u” (jednostka wyniku) i ścieżka. */
export const seqKey = (path: number[], root = 'r'): string => [root, ...path].join('.');

export const caretAtEnd = (body: MathNode[], res = false): Caret => ({ path: [], i: body.length, anchor: null, res });

/** Ciąg węzłów wskazany ścieżką; null, gdy ścieżka jest nieprawidłowa. */
export function getSeq(body: MathNode[], path: number[]): MathNode[] | null {
  let seq = body;
  for (let k = 0; k + 1 < path.length; k += 2) {
    const n = seq[path[k]];
    if (!n || n.t === 'ch' || !n.s[path[k + 1]]) return null;
    seq = n.s[path[k + 1]];
  }
  return path.length % 2 === 0 ? seq : null;
}

/** Poprawia kursor, który po cofnięciu/zmianie danych może wskazywać nieistniejące miejsce. */
function validCells(body: MathNode[], c: Caret): boolean {
  if (!c.cells || c.path.length < 2) return false;
  const k = c.path.length - 2;
  const n = getSeq(body, c.path.slice(0, k))?.[c.path[k]];
  return !!n && n.t === 'mat' && c.cells.a >= 0 && c.cells.a < n.s.length;
}

export function fixCaret(body: MathNode[], c: Caret): Caret {
  const seq = getSeq(body, c.path);
  if (!seq) return caretAtEnd(body);
  const i = Math.min(Math.max(c.i, 0), seq.length);
  const a = c.anchor === null ? null : Math.min(Math.max(c.anchor, 0), seq.length);
  const n = seq[i];
  let lvl = c.lvl;
  if (lvl !== undefined) {
    const par = c.path.length >= 2 ? getSeq(body, c.path.slice(0, -2))?.[c.path[c.path.length - 2]] : undefined;
    const si = c.path[c.path.length - 1];
    if (!par || par.t !== 'prog' || i !== seq.length || a !== null || c.op || lvl < 1 || lvl >= progBarsAt(par, si).length || progBarsAt(par, si)[lvl].b !== si) lvl = undefined;
  }
  let blk = c.blk;
  let lines = c.lines;
  if (lines) {
    const par = c.path.length >= 2 ? getSeq(body, c.path.slice(0, -2))?.[c.path[c.path.length - 2]] : undefined;
    if (!par || par.t !== 'prog' || lines.a < 0 || lines.a >= par.s.length || c.res) lines = undefined;
  }
  if (blk) {
    const par = c.path.length >= 2 ? getSeq(body, c.path.slice(0, -2))?.[c.path[c.path.length - 2]] : undefined;
    const si = c.path[c.path.length - 1];
    if (!par || par.t !== 'prog' || i !== 0 || a !== null || !(par.lv[si] > 0) || (si > 0 && par.lv[si - 1] >= par.lv[si])) blk = undefined;
  }
  // else, break, continue, try i on error nie mają miejsca z prawej strony: kursor za nimi zamienia się w zaznaczenie słowa
  let ii = i;
  let wantOp = !!c.op;
  if (lvl === undefined && !blk && a === null && ii === 1 && seq.length === 1 && c.path.length >= 2) {
    const f = seq[0];
    const par = getSeq(body, c.path.slice(0, -2))?.[c.path[c.path.length - 2]];
    if (f.t === 'ch' && NO_OPERAND.includes(f.c) && par && par.t === 'prog') {
      ii = 0;
      wantOp = true;
    }
  }
  const nn = seq[ii];
  return { path: c.path, i: ii, anchor: a === ii ? null : a, res: c.res && c.path.length === 0, op: wantOp && !!nn && isEditOp(nn) && !blk, side: c.side, cells: validCells(body, c) ? c.cells : undefined, lvl, blk, lines };
}

/** Węzły, które nie są operandem: działania i przecinek (separator argumentów). */
const isOp = (n: MathNode): boolean => n.t === 'ch' && (isBrk(n.c) || n.c === '+' || n.c === '-' || n.c === '*' || n.c === ':=' || n.c === ',' || n.c === '..' || isRel(n.c) || isProgCh(n.c));
/** Porównanie, działanie logiczne (∧ ∨) albo negacja ¬: znaki o najniższym priorytecie, jak „:=”. */
const isRel = (c: string): boolean => isCmp(c) || isLogic(c) || c === NOT;
const isStrongOp = (n: MathNode | undefined): boolean => !!n && n.t === 'ch' && (n.c === '*' || n.c === BRK + '*' || n.c === BRK + '/' || n.c === BRK + '-' || n.c === BRK + '+' || n.c === ':=' || n.c === ',' || n.c === '..' || isRel(n.c) || isProgCh(n.c));
/** Znak − użyty jako znak liczby (plus nim nie bywa) (na początku albo po „·”, „:=”, „,”, porównaniu), a nie jako działanie dwuargumentowe; ¬ jest zawsze jednoargumentowe. */
const isUnary = (seq: MathNode[], k: number): boolean => {
  const n = seq[k];
  return !!n && n.t === 'ch' && (n.c === NOT || isKw(n.c) || (n.c === '-' && (k === 0 || isStrongOp(seq[k - 1]))));
};

/**
 * Puste miejsca (placeholdery) są wyliczane, nie przechowywane: zwraca numery przerw w ciągu, w których brakuje
 * operandu (puste pole, działanie bez argumentu, potęga bez podstawy). Kursor stojący w takiej przerwie
 * „zajmuje” miejsce placeholdera.
 */
export function slotsOf(seq: MathNode[]): Set<number> {
  const out = new Set<number>();
  if (!seq.length) {
    out.add(0);
    return out;
  }
  seq.forEach((n, k) => {
    if (n.t === 'sup' || n.t === 'idx' || (n.t === 'ch' && (n.c === TR || n.c === FACT))) {
      if (k === 0 || isOp(seq[k - 1])) out.add(k);
      return;
    }
    if (!isOp(n)) return;
    if (n.t === 'ch' && isKw(n.c)) {
      // słowo kluczowe programu to operator przedrostkowy: miejsce na wyrażenie ma tylko if, while, for, return…
      if (KW_EXPR.includes(n.c) && (k + 1 === seq.length || (isOp(seq[k + 1]) && !isUnary(seq, k + 1)))) out.add(k + 1);
      return;
    }
    if (!isUnary(seq, k) && (k === 0 || isOp(seq[k - 1]))) out.add(k);
    if (k + 1 === seq.length || (isOp(seq[k + 1]) && !isUnary(seq, k + 1))) out.add(k + 1);
  });
  return out;
}

/** Elementy, których symbol można zmienić w trakcie edycji: + − · := oraz kreska ułamka, potęga i pierwiastek. */
export const isEditOp = (n: MathNode): boolean => (n.t === 'ch' && (isBrk(n.c) || n.c === '+' || n.c === '-' || n.c === '*' || n.c === ':=' || n.c === TR || n.c === FACT || isRel(n.c) || isKw(n.c) || n.c === LARROW)) || n.t === 'prog' || n.t === 'frac' || n.t === 'sup' || n.t === 'idx' || n.t === 'sqrt' || n.t === 'paren' || n.t === 'det' || n.t === 'mat';
/** Symbol transpozycji (indeks górny T, wprost w ciągu znaków). */
export const TR = 'ᵀ';
/** Silnia (symbol postfiksowy n!). */
export const FACT = '!';
const isPostOp = (n: MathNode | undefined): boolean => !!n && n.t === 'ch' && (n.c === TR || n.c === FACT);
/** Element, na którym kursor najpierw staje (jako na symbolu), zanim wejdzie do środka: potęga, nawias, wyznacznik. */
const opFirst = (n: MathNode): boolean => n.t === 'prog' || n.t === 'sup' || n.t === 'idx' || n.t === 'paren' || n.t === 'det' || n.t === 'mat' || (n.t === 'ch' && isEditOp(n));
const isPost = (n: MathNode | undefined): boolean => !!n && (n.t === 'sup' || n.t === 'sub' || n.t === 'idx' || (n.t === 'ch' && (n.c === TR || n.c === FACT)));
/**
 * Wyjście z edycji symbolu działania. Zwykły znak: kursor za nim. Struktura: kursor wchodzi do jej prawej części
 * (mianownik, liczba podpierwiastkowa, wykładnik), chyba że `enter` jest false – wtedy zostaje przed nią.
 */
function clearOp(ed: Ed, enter = true): void {
  const c = ed.caret;
  if (!c.op) return;
  c.op = false;
  const n = seqOf(ed)[c.i];
  if (!n) return;
  if (n.t === 'ch') c.i++;
  else if (n.t === 'paren' || n.t === 'det' || n.t === 'mat' || n.t === 'prog') {
    if (c.side === 1) c.i++;
    else if (enter) {
      c.path = [...c.path, c.i, 0];
      c.i = 0;
    }
  } else if (enter) {
    c.path = [...c.path, c.i, n.t === 'frac' || n.t === 'sqrt' ? 1 : 0];
    c.i = 0;
  }
}
const seqOf = (ed: Ed): MathNode[] => getSeq(ed.body, ed.caret.path) ?? ed.body;
const isStruct = (n: MathNode): n is Extract<MathNode, { s: MathNode[][] }> => n.t !== 'ch';
const allEmpty = (n: Extract<MathNode, { s: MathNode[][] }>): boolean => n.s.every((s) => s.length === 0);

export function cloneNodes(nodes: MathNode[]): MathNode[] {
  return nodes.map((n): MathNode => (n.t === 'ch' ? { id: newId(), t: 'ch', c: n.c } : n.t === 'mat' ? { id: newId(), t: 'mat', r: n.r, c: n.c, s: n.s.map(cloneNodes) } : n.t === 'prog' ? { id: newId(), t: 'prog', s: n.s.map(cloneNodes), lv: [...n.lv] } : { id: newId(), t: n.t, s: n.s.map(cloneNodes) }));
}

function mkStruct(t: StructKind, seqs?: MathNode[][]): MathNode {
  const s: MathNode[][] = [];
  for (let i = 0; i < STRUCT_SEQS[t]; i++) s.push(seqs?.[i] ?? []);
  return { id: newId(), t, s };
}

const selRange = (c: Caret): [number, number] | null =>
  c.anchor === null || c.anchor === c.i ? null : [Math.min(c.anchor, c.i), Math.max(c.anchor, c.i)];

/** Kursor za wynikiem wraca na koniec wzoru (przed dalszą edycją). */
function leaveResult(ed: Ed): void {
  if (ed.caret.res) ed.caret = caretAtEnd(ed.body);
}

function deleteSel(ed: Ed): boolean {
  const r = selRange(ed.caret);
  if (!r) return false;
  seqOf(ed).splice(r[0], r[1] - r[0]);
  ed.caret.i = r[0];
  ed.caret.anchor = null;
  return true;
}

/** Zaznaczone węzły (kopie). */
export function selectionNodes(ed: Ed): MathNode[] {
  const ls = lineSpan(ed);
  if (ls) {
    // zaznaczone linie kopiują się jako mniejszy program
    const base = ls.node.lv[ls.lo];
    return [{ id: newId(), t: 'prog', s: ls.node.s.slice(ls.lo, ls.hi + 1).map(cloneNodes), lv: ls.node.lv.slice(ls.lo, ls.hi + 1).map((v) => Math.max(0, v - base)) }];
  }
  const cr = cellRect(ed);
  if (cr) {
    // zaznaczone komórki kopiują się jako mniejsza macierz
    const s: MathNode[][] = [];
    for (let rr = cr.r0; rr <= cr.r1; rr++) for (let cc = cr.c0; cc <= cr.c1; cc++) s.push(cloneNodes(cr.node.s[rr * cr.node.c + cc]));
    return [{ id: newId(), t: 'mat', r: cr.r1 - cr.r0 + 1, c: cr.c1 - cr.c0 + 1, s }];
  }
  const r = selRange(ed.caret);
  return r ? cloneNodes(seqOf(ed).slice(r[0], r[1])) : [];
}

export function hasSelection(ed: Ed): boolean {
  return !!selRange(ed.caret) || !!cellRect(ed) || !!lineSpan(ed);
}

/** Zapis tekstowy fragmentu (do schowka systemowego). */
export function nodesToText(nodes: MathNode[]): string {
  return nodes
    .map((n) => {
      if (n.t === 'ch') return isBrk(n.c) ? brkOp(n.c) : n.c;
      const a = nodesToText(n.s[0]);
      if (n.t === 'frac') return `(${a})/(${nodesToText(n.s[1])})`;
      if (n.t === 'sup') return `^(${a})`;
      if (n.t === 'det') return `|${a}|`;
      if (n.t === 'sub') return `_${a}`;
      if (n.t === 'idx') return `[${n.s[0].map((x) => nodesToText([x])).join('')}]`;
      if (n.t === 'mat') return `[${n.s.map(nodesToText).join(' ')}]`;
      if (n.t === 'prog') return n.s.map((l, k) => '  '.repeat(n.lv[k]) + nodesToText(l)).join('\n');
      if (n.t === 'sqrt') return a ? `root(${a},${nodesToText(n.s[1])})` : `sqrt(${nodesToText(n.s[1])})`;
      return `(${a})`;
    })
    .join('');
}

export function insertNodes(ed: Ed, nodes: MathNode[]): void {
  if (!nodes.length) return;
  dropCells(ed, true);
  clearOp(ed);
  leaveResult(ed);
  deleteSel(ed);
  const pa = progAround(ed);
  const pp = nodes[0];
  if (pa && nodes.length === 1 && pp.t === 'prog' && ed.caret.path.length === pa.k + 2 && pa.node.s.length + pp.s.length <= PROG_MAX_LINES) {
    // wklejone linie programu wchodzą do programu, w którym stoi kursor: pusta linia jest zastępowana, inaczej linie dochodzą pod bieżącą
    const { node, si } = pa;
    const empty = !node.s[si].length;
    const base = empty ? node.lv[si] : node.lv[si] + (isOpener(node.s[si]) ? 1 : 0);
    const at = empty ? si : si + 1;
    node.s.splice(at, empty ? 1 : 0, ...pp.s);
    node.lv.splice(at, empty ? 1 : 0, ...pp.lv.map((v) => Math.min(PROG_MAX_LEVEL, v + base)));
    node.lv[0] = 0;
    const last = at + pp.s.length - 1;
    ed.caret.path = [...ed.caret.path.slice(0, -1), last];
    ed.caret.i = node.s[last].length;
    ed.caret.anchor = null;
    return;
  }
  seqOf(ed).splice(ed.caret.i, 0, ...nodes);
  ed.caret.i += nodes.length;
}

export function selectAll(ed: Ed): void {
  clearOp(ed, false);
  const seq = seqOf(ed);
  ed.caret.res = false;
  ed.caret.anchor = seq.length ? 0 : null;
  ed.caret.i = seq.length;
}

/** Usuwa zaznaczenie (np. klawisz Delete albo wycięcie). */
export function deleteSelection(ed: Ed): boolean {
  if (ed.caret.cells) return deleteCells(ed);
  if (ed.caret.lines) return deleteLines(ed);
  return deleteSel(ed);
}

// ------------------------------------------------------------------------------------------------
// Ruch kursora
// ------------------------------------------------------------------------------------------------

/** Zwraca 'edge', gdy kursor stoi na końcu wzoru i nie ma dokąd iść (decyzję podejmuje wywołujący). */
export function moveRight(ed: Ed): 'edge' | undefined {
  const c = ed.caret;
  if (c.cells) {
    dropCells(ed, true);
    return;
  }
  const r = selRange(c);
  if (r) {
    c.i = r[1];
    c.anchor = null;
    return;
  }
  c.anchor = null;
  if (c.res) return 'edge';
  if (c.lines) {
    const r = lineSpan(ed);
    dropLines(ed);
    if (r) {
      c.path = [...c.path.slice(0, -1), r.hi];
      c.i = r.node.s[r.hi].length;
    }
    return;
  }
  if (c.blk) {
    // przed kreską → kreska zaznaczona → wnętrze bloku (początek jego pierwszej linii)
    c.blk = c.blk === 1 ? 2 : undefined;
    return;
  }
  if (c.op) {
    const a = progAround(ed);
    const k = seqOf(ed)[c.i];
    if (a && c.path.length === a.k + 2 && c.i === 0 && k.t === 'ch' && NO_OPERAND.includes(k.c)) {
      // else, break, continue, try, on error nie mają miejsca z prawej strony: kursor skacze do wnętrza instrukcji (albo dalej)
      c.op = false;
      if (isOpener(a.node.s[a.si]) && a.si + 1 < a.node.s.length && a.node.lv[a.si + 1] > a.node.lv[a.si]) {
        c.path = [...c.path.slice(0, -1), a.si + 1];
        c.i = 0;
        c.blk = 1;
        return;
      }
      c.i = seqOf(ed).length;
      return moveRight(ed);
    }
    clearOp(ed);
    return;
  }
  const seq = seqOf(ed);
  if (c.i < seq.length) {
    const n = seq[c.i];
    if (opFirst(n)) {
      // najpierw symbol działania (^, +, −, ·, :=, ᵀ) albo lewy nawias / kreska wyznacznika
      c.op = true;
      c.side = 0;
    } else if (isStruct(n)) {
      c.path = [...c.path, c.i, 0];
      c.i = 0;
    } else c.i++;
  } else if (c.path.length) {
    const ni = c.path[c.path.length - 2];
    const si = c.path[c.path.length - 1];
    const parent = getSeq(ed.body, c.path.slice(0, -2))![ni];
    if (parent.t === 'prog') {
      // za końcem linii: szczeliny między szarymi kreskami (od najbliższej tekstu do skrajnej), potem następna linia
      // (kursor zajmuje wtedy całą wysokość instrukcji; dojście tu jest możliwe tylko z jej ostatniej linii)
      const bars = progBarsAt(parent, si);
      const cur = c.lvl ?? bars.length;
      if (cur - 1 >= 1 && bars[cur - 1].b === si) {
        c.lvl = cur - 1;
        return;
      }
      c.lvl = undefined;
    }
    if ((parent.t === 'mat' || parent.t === 'prog') && si < parent.s.length - 1) {
      // koniec komórki: początek następnej (po ostatniej w wierszu – początek następnego wiersza)
      c.path = [...c.path.slice(0, -1), si + 1];
      c.i = 0;
      if (parent.t === 'prog' && parent.lv[si + 1] > parent.lv[si]) c.blk = 1; // dalej zaczyna się blok: najpierw kursor przed jego kreską
      return;
    }
    c.path = c.path.slice(0, -2);
    c.i = ni;
    // koniec licznika / stopnia: następny jest symbol (kreska ułamka, znak pierwiastka)
    if ((parent.t === 'frac' || parent.t === 'sqrt') && si === 0) c.op = true;
    else if (parent.t === 'paren' || parent.t === 'det' || parent.t === 'mat') {
      c.op = true; // za końcem zawartości: prawy nawias / kreska
      c.side = 1;
    } else c.i = ni + 1;
  } else return 'edge';
}

/** Kursor za wynikiem (gdy wynik nie ma jednostki do edycji). */
export function caretToResult(ed: Ed): void {
  if (ed.result) ed.caret = caretAtEnd(ed.body, true);
}

/** Zwraca 'edge', gdy kursor stoi na początku wzoru. */
export function moveLeft(ed: Ed): 'edge' | undefined {
  const c = ed.caret;
  if (c.cells) {
    dropCells(ed);
    return;
  }
  const r = selRange(c);
  if (r) {
    c.i = r[0];
    c.anchor = null;
    return;
  }
  c.anchor = null;
  if (c.res) {
    c.res = false;
    return;
  }
  if (c.lines) {
    const r = lineSpan(ed);
    dropLines(ed);
    if (r) {
      c.path = [...c.path.slice(0, -1), r.lo];
      c.i = 0;
    }
    return;
  }
  let fromPre = false;
  if (c.blk) {
    if (c.blk === 2) {
      c.blk = 1; // kreska zaznaczona → kursor przed nią
      return;
    }
    c.blk = undefined; // przed kreską → koniec linii nad blokiem
    fromPre = true;
  }
  if (c.lvl !== undefined) {
    const par = getSeq(ed.body, c.path.slice(0, -2))![c.path[c.path.length - 2]] as Extract<MathNode, { t: 'prog' }>;
    c.lvl = c.lvl + 1 >= progBarsAt(par, c.path[c.path.length - 1]).length ? undefined : c.lvl + 1;
    return;
  }
  if (c.op) {
    const n = seqOf(ed)[c.i];
    c.op = false;
    if (n && (n.t === 'paren' || n.t === 'det' || n.t === 'mat' || n.t === 'prog')) {
      if (c.side === 1) {
        // z prawego nawiasu w lewo: koniec zawartości (dla macierzy – ostatnia komórka)
        const last = n.s.length - 1;
        c.path = [...c.path, c.i, n.t === 'mat' ? last : 0];
        c.i = n.s[n.t === 'mat' ? last : 0].length;
      }
      return;
    }
    if (n && (n.t === 'frac' || n.t === 'sqrt')) {
      // z kreski ułamka / znaku pierwiastka w lewo: koniec licznika / stopnia
      c.path = [...c.path, c.i, 0];
      c.i = n.s[0].length;
    }
    return;
  }
  const seq = seqOf(ed);
  if (c.i > 0) {
    const n = seq[c.i - 1];
    if (n.t === 'paren' || n.t === 'det' || n.t === 'mat') {
      c.i--;
      c.op = true;
      c.side = 1;
    } else if (isStruct(n)) {
      const last = n.s.length - 1;
      c.path = [...c.path, c.i - 1, last];
      c.i = n.s[last].length;
    } else if (isEditOp(n)) {
      c.i--;
      c.op = true;
    } else c.i--;
  } else if (c.path.length) {
    const ni = c.path[c.path.length - 2];
    const si = c.path[c.path.length - 1];
    const parent = getSeq(ed.body, c.path.slice(0, -2))![ni];
    if (parent.t === 'prog' && si > 0 && !fromPre && parent.lv[si] > parent.lv[si - 1]) {
      c.blk = 2; // z początku bloku: najpierw jego kreska (zaznaczona)
      return;
    }
    if ((parent.t === 'mat' || parent.t === 'prog') && si > 0) {
      c.path = [...c.path.slice(0, -1), si - 1];
      if (parent.t === 'prog') {
        // wchodzimy od prawej: najpierw szczelina za kreską najbardziej zewnętrznej instrukcji kończącej się w tej linii
        const bars = progBarsAt(parent, si - 1);
        const k = bars.findIndex((b, j) => j >= 1 && b.b === si - 1);
        if (k >= 1) c.lvl = k;
      }
      c.i = parent.s[si - 1].length;
      return;
    }
    c.path = c.path.slice(0, -2);
    c.i = ni;
    // początek mianownika / liczby podpierwiastkowej / wykładnika: z lewej jest symbol
    if ((parent.t === 'frac' || parent.t === 'sqrt') && si === 1) c.op = true;
    else if (parent.t === 'sup' || parent.t === 'idx') c.op = true;
    else if (parent.t === 'paren' || parent.t === 'det' || parent.t === 'mat' || parent.t === 'prog') {
      c.op = true;
      c.side = 0;
    }
  } else return 'edge';
}

/** Góra/dół: przejście między licznikiem a mianownikiem najbliższego ułamka. */
export function moveVertical(ed: Ed, down: boolean): boolean {
  ed.caret.lvl = undefined;
  ed.caret.blk = undefined;
  ed.caret.lines = undefined;
  const c = ed.caret;
  c.anchor = null;
  for (let k = c.path.length - 2; k >= 0; k -= 2) {
    const n = getSeq(ed.body, c.path.slice(0, k))![c.path[k]];
    const si = c.path[k + 1];
    if (n.t === 'prog' && si + (down ? 1 : -1) >= 0 && si + (down ? 1 : -1) < n.s.length) {
      // między liniami programu: ta sama pozycja w linii (albo koniec linii, gdy kursor jest głębiej)
      const ns = si + (down ? 1 : -1);
      const keep = k === c.path.length - 2 ? c.i : n.s[ns].length;
      c.path = [...c.path.slice(0, k + 1), ns];
      c.i = Math.min(keep, n.s[ns].length);
      return true;
    }
    if (n.t === 'frac' && ((down && si === 0) || (!down && si === 1))) {
      const ns = down ? 1 : 0;
      c.path = [...c.path.slice(0, k + 1), ns];
      c.i = down ? 0 : n.s[ns].length;
      return true;
    }
  }
  return false;
}

export function moveHome(ed: Ed, extend: boolean): void {
  dropCells(ed);
  clearOp(ed, false);
  const c = ed.caret;
  c.lvl = undefined;
  c.blk = undefined;
  c.lines = undefined;
  if (c.res) c.res = false;
  if (extend) c.anchor ??= c.i;
  else c.anchor = null;
  c.i = 0;
  if (c.anchor === c.i) c.anchor = null;
}

export function moveEnd(ed: Ed, extend: boolean): void {
  dropCells(ed, true);
  clearOp(ed, false);
  const c = ed.caret;
  c.lvl = undefined;
  c.blk = undefined;
  c.lines = undefined;
  if (c.res) c.res = false;
  if (extend) c.anchor ??= c.i;
  else c.anchor = null;
  c.i = seqOf(ed).length;
  if (c.anchor === c.i) c.anchor = null;
}

/** Shift + strzałka: rozszerza zaznaczenie w obrębie bieżącego ciągu. */
export function extend(ed: Ed, dir: -1 | 1): void {
  if (extendCells(ed, dir === 1 ? 'right' : 'left')) return;
  clearOp(ed, false);
  const c = ed.caret;
  if (c.res) return;
  const len = seqOf(ed).length;
  c.anchor ??= c.i;
  c.i = Math.min(len, Math.max(0, c.i + dir));
  if (c.anchor === c.i) c.anchor = null;
}

// ------------------------------------------------------------------------------------------------
// Kasowanie
// ------------------------------------------------------------------------------------------------

/** Zastępuje strukturę zawartością jej ciągów; zwraca pozycję kursora (względem początku struktury) dla ciągu `si`. */
function unwrap(ed: Ed, si: number): void {
  const c = ed.caret;
  const ni = c.path[c.path.length - 2];
  const parentPath = c.path.slice(0, -2);
  const pseq = getSeq(ed.body, parentPath)!;
  const node = pseq[ni] as Extract<MathNode, { s: MathNode[][] }>;
  let offset = 0;
  for (let k = 0; k < si; k++) offset += node.s[k].length;
  offset += c.i;
  pseq.splice(ni, 1, ...node.s.flat());
  c.path = parentPath;
  c.i = ni + offset;
}

/** Kasowanie symbolu działania w trybie jego edycji: zwykły znak znika, struktura rozpada się na swoje części. */
function deleteOp(ed: Ed): void {
  const c = ed.caret;
  const seq = seqOf(ed);
  const n = seq[c.i];
  c.op = false;
  if (!n) return;
  if (n.t === 'mat') {
    // najpierw zaznaczenie całej macierzy (kolejne Backspace/Delete ją usuwa); macierz 1×1 nie ma czego zaznaczać
    if (n.s.length === 1) seq.splice(c.i, 1, ...n.s[0]);
    else {
      c.path = [...c.path, c.i, n.s.length - 1];
      c.i = 0;
      c.cells = { a: 0 };
    }
    return;
  }
  if (n.t === 'ch') removeAt(ed, c.i);
  else if (n.t === 'prog') seq.splice(c.i, 1);
  else if (n.t !== 'sub') seq.splice(c.i, 1, ...n.s.flat());
}

/** Backspace / Delete na pustym miejscu (placeholderze): usuwa sąsiednie działanie albo rozpakowuje potęgę. */
function deleteAtSlot(ed: Ed, forward: boolean): boolean {
  const c = ed.caret;
  const seq = seqOf(ed);
  if (!seq.length || !slotsOf(seq).has(c.i)) return false;
  const left = c.i > 0 && isOp(seq[c.i - 1]);
  const R = seq[c.i];
  const right = !!R && isOp(R);
  const sup = !!R && (R.t === 'sup' || R.t === 'idx');
  const killLeft = () => void removeAt(ed, c.i - 1);
  const killRight = () => void removeAt(ed, c.i);
  const unwrapSup = () => seq.splice(c.i, 1, ...(R as Extract<MathNode, { s: MathNode[][] }>).s[0]);
  if (forward) {
    if (right) killRight();
    else if (sup) unwrapSup();
    else if (left) killLeft();
    else return false;
  } else if (sup) unwrapSup();
  else if (left) killLeft();
  else if (right) killRight();
  else return false;
  return true;
}

/** Backspace / Delete w pustym elemencie wektora (macierzy z jedną kolumną albo jednym wierszem) usuwa ten element i zmniejsza wektor. */
function deleteEmptyVecCell(ed: Ed, forward: boolean): boolean {
  const c = ed.caret;
  if (c.path.length < 2 || c.res || c.op || seqOf(ed).length) return false;
  const ni = c.path[c.path.length - 2];
  const si = c.path[c.path.length - 1];
  const parent = getSeq(ed.body, c.path.slice(0, -2))?.[ni];
  if (!parent || parent.t !== 'mat') return false;
  const col = parent.c === 1 && parent.r > 1;
  const row = parent.r === 1 && parent.c > 1;
  if (!col && !row) return false;
  parent.s.splice(si, 1);
  if (col) parent.r--;
  else parent.c--;
  const n = parent.s.length;
  const to = forward ? Math.min(si, n - 1) : Math.max(si - 1, 0);
  c.path = [...c.path.slice(0, -1), to];
  c.i = forward ? 0 : parent.s[to].length;
  c.anchor = null;
  c.cells = undefined;
  return true;
}

export function backspace(ed: Ed): void {
  const c = ed.caret;
  if (c.lines) {
    deleteLines(ed);
    return;
  }
  if (c.lvl !== undefined) {
    c.lvl = undefined; // w szczelinie między kreskami nic nie ma do skasowania
    return;
  }
  if (c.blk) {
    if (c.blk === 2) clearBlock(ed);
    return;
  }
  if (c.cells && deleteCells(ed)) return;
  if (c.res) {
    ed.result = false;
    ed.caret = caretAtEnd(ed.body);
    return;
  }
  if (c.op) {
    deleteOp(ed);
    return;
  }
  if (deleteSel(ed)) return;
  if (deleteEmptyVecCell(ed, false)) return;
  if (deleteAtSlot(ed, false)) return;
  const seq = seqOf(ed);
  if (c.i > 0) {
    const n = seq[c.i - 1];
    if (n.t === 'paren' || n.t === 'det') {
      // tuż za zamykającym nawiasem / kreską: od razu zdejmuje nawias (zawartość zostaje)
      seq.splice(c.i - 1, 1, ...n.s[0]);
      c.i += n.s[0].length - 1;
      return;
    }
    if (!isStruct(n) || allEmpty(n)) {
      if (!removeAt(ed, c.i - 1)) moveLeft(ed);
    } else moveLeft(ed);
  } else if (c.path.length) {
    const ni = c.path[c.path.length - 2];
    const si = c.path[c.path.length - 1];
    const parent = getSeq(ed.body, c.path.slice(0, -2))![ni];
    // w pierwiastku z zawartym stopniem najpierw przechodzimy do stopnia
    if (parent.t === 'prog') {
      if (allEmpty(parent)) unwrap(ed, si);
      else if (!parent.s[si].length) removeProgLine(ed, parent, si, false);
      else moveLeft(ed);
    } else if (parent.t === 'sqrt' && si === 1 && parent.s[0].length) moveLeft(ed);
    else if (parent.t === 'mat' && !allEmpty(parent)) moveLeft(ed);
    else unwrap(ed, si);
  }
}

export function del(ed: Ed): void {
  const c = ed.caret;
  if (c.lines) {
    deleteLines(ed);
    return;
  }
  if (c.lvl !== undefined) {
    c.lvl = undefined;
    return;
  }
  if (c.blk) {
    if (c.blk === 2) clearBlock(ed);
    return;
  }
  if (c.res) return;
  if (c.cells && deleteCells(ed)) return;
  if (c.op) {
    deleteOp(ed);
    return;
  }
  if (deleteSel(ed)) return;
  // Delete tuż przed znakiem „=” kasuje wynik
  if (ed.result && !c.path.length && c.i === ed.body.length) {
    ed.result = false;
    return;
  }
  if (deleteEmptyVecCell(ed, true)) return;
  if (deleteAtSlot(ed, true)) return;
  const seq = seqOf(ed);
  if (c.i === seq.length && c.path.length) {
    // tuż przed zamykającym nawiasem / kreską: od razu zdejmuje nawias
    const ni = c.path[c.path.length - 2];
    const up = getSeq(ed.body, c.path.slice(0, -2))!;
    const parent = up[ni];
    if (parent.t === 'prog') {
      const si = c.path[c.path.length - 1];
      if (allEmpty(parent)) unwrap(ed, si);
      else if (!seq.length) removeProgLine(ed, parent, si, true);
      return;
    }
    if (parent.t === 'paren' || parent.t === 'det') {
      up.splice(ni, 1, ...parent.s[0]);
      c.path = c.path.slice(0, -2);
      c.i = ni + parent.s[0].length;
      return;
    }
  }
  if (c.i < seq.length) {
    const n = seq[c.i];
    if (n.t === 'paren' || n.t === 'det') {
      // tuż przed otwierającym nawiasem / kreską: od razu zdejmuje nawias
      seq.splice(c.i, 1, ...n.s[0]);
      return;
    }
    if (!isStruct(n) || allEmpty(n)) {
      if (!removeAt(ed, c.i)) moveRight(ed);
    } else moveRight(ed);
  }
}

// ------------------------------------------------------------------------------------------------
// Wpisywanie
// ------------------------------------------------------------------------------------------------

/** Początek bieżącego operandu: ciąg węzłów, który nie jest działaniem (np. „2x” albo „(a+b)”). */
function operandStart(seq: MathNode[], i: number): number {
  let j = i;
  while (j > 0 && !isOp(seq[j - 1])) j--;
  return j;
}

const isNumCh = (n: MathNode | undefined): boolean => !!n && n.t === 'ch' && /^[0-9.]$/.test(n.c);
const isPlainCh = (n: MathNode | undefined): boolean => !!n && n.t === 'ch' && !isOp(n) && n.c !== TR && n.c !== FACT;

/**
 * Początek ostatniego „czynnika” przed pozycją i: liczba i następująca po niej nazwa (2m) to osobne czynniki,
 * więc dzielenie obejmuje tylko m. Czynnik to struktura, puste miejsce, liczba albo nazwa, wraz z potęgami.
 */
function factorStart(seq: MathNode[], i: number): number {
  let e = i;
  while (e > 0 && isPost(seq[e - 1])) e--;
  if (e === 0) return e;
  const base = seq[e - 1];
  if (base.t !== 'ch') return e - 1;
  if (!isPlainCh(base)) return e;
  let r0 = e;
  while (r0 > 0 && isPlainCh(seq[r0 - 1])) r0--;
  let k = r0;
  while (k < e && isNumCh(seq[k])) k++;
  // cyfry na początku ciągu to osobna liczba, o ile po nich jest nazwa
  return k > r0 && k < e ? k : r0;
}

/** Koniec czynnika leżącego tuż za kursorem (dla /, ^, \\ i zamiany działań); przed potęgą/indeksem nic nie jest „za kursorem”. */
function afterFactor(seq: MathNode[], i: number): number {
  const n = seq[i];
  if (!n || isPost(n)) return i;
  return factorEnd(seq, i);
}

/** Koniec czynnika zaczynającego się na pozycji i (do zaznaczania spacją). */
function factorEnd(seq: MathNode[], i: number): number {
  if (i >= seq.length) return i;
  let e = i;
  const n = seq[i];
  if (n.t !== 'ch') e = i + 1;
  else if (isPlainCh(n)) {
    let r1 = i;
    while (r1 < seq.length && isPlainCh(seq[r1])) r1++;
    if (isNumCh(n)) {
      e = i;
      while (e < r1 && isNumCh(seq[e])) e++;
    } else e = r1;
  } else return i;
  while (e < seq.length && isPost(seq[e])) e++;
  return e;
}

function enter(ed: Ed, at: number, si: number): void {
  ed.caret.path = [...ed.caret.path, at, si];
  ed.caret.i = 0;
  ed.caret.anchor = null;
}

function insertFraction(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  let from: number;
  let to: number;
  let after = 0;
  if (r) [from, to] = r;
  else {
    to = ed.caret.i;
    from = factorStart(seq, to);
    after = afterFactor(seq, to);
  }
  // liczba/zmienna przed kursorem trafia do licznika, ta za kursorem – do mianownika
  const num = seq.splice(from, to - from);
  const den = r ? [] : seq.splice(from, after - to);
  seq.splice(from, 0, mkStruct('frac', [num, den]));
  ed.caret.i = from;
  enter(ed, from, num.length ? 1 : 0);
  ed.caret.i = num.length ? den.length : 0;
}

function insertSup(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  if (r) {
    // zaznaczony fragment staje się podstawą potęgi; wieloskładnikowy ujmujemy w nawias
    const part = seq.splice(r[0], r[1] - r[0]);
    const token = part.length === 1 || (part.every((n) => n.t === 'ch' && !isOp(n)) && (part.every((n) => n.t === 'ch' && /[0-9.]/.test(n.c)) || part.every((n) => n.t === 'ch' && !/[0-9.]/.test(n.c))));
    const base: MathNode[] = token ? part : [mkStruct('paren', [part])];
    seq.splice(r[0], 0, ...base, mkStruct('sup'));
    enter(ed, r[0] + base.length, 0);
    return;
  }
  let i = ed.caret.i;
  if (seq[i - 1]?.t === 'sup') {
    // potęga potęgi: dotychczasowy czynnik (np. 3²) trafia w nawias, który dopiero jest potęgowany
    const from = factorStart(seq, i);
    const part = seq.splice(from, i - from);
    seq.splice(from, 0, mkStruct('paren', [part]));
    i = from + 1;
  }
  // liczba/zmienna za kursorem staje się wykładnikiem
  const exp = seq.splice(i, afterFactor(seq, i) - i);
  seq.splice(i, 0, mkStruct('sup', [exp]));
  enter(ed, i, 0);
  ed.caret.i = exp.length;
}

function insertWrap(ed: Ed, t: 'paren' | 'sqrt' | 'det'): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  if (t === 'sqrt' && !r) {
    // liczba/zmienna przed kursorem jest stopniem, ta za kursorem – liczbą podpierwiastkową
    const i = ed.caret.i;
    const from = factorStart(seq, i);
    const idx = seq.splice(from, i - from);
    const rad = seq.splice(from, afterFactor(seq, from) - from);
    seq.splice(from, 0, mkStruct('sqrt', [idx, rad]));
    enter(ed, from, 1);
    ed.caret.i = rad.length;
    return;
  }
  const inner = r ? seq.splice(r[0], r[1] - r[0]) : [];
  const at = r ? r[0] : ed.caret.i;
  seq.splice(at, 0, mkStruct(t, t === 'sqrt' ? [[], inner] : [inner]));
  enter(ed, at, t === 'sqrt' ? 1 : 0);
  ed.caret.i = inner.length;
}

/** Indeks dolny (skrót „_”): dołącza się do nazwy zmiennej przed kursorem. */
function insertSub(ed: Ed): void {
  if (inSub(ed)) return;
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  if (r) {
    ed.caret.i = r[1];
    ed.caret.anchor = null;
  }
  const i = ed.caret.i;
  const prev = seq[i - 1];
  if (!prev || prev.t !== 'ch' || !isPlainCh(prev)) return;
  const j = factorStart(seq, i);
  if (j >= i || isNumCh(seq[j])) return; // indeks ma sens tylko przy nazwie, nie przy liczbie
  seq.splice(i, 0, mkStruct('sub'));
  enter(ed, i, 0);
}

// ------------------------------------------------------------------------------------------------
// Macierze, indeksy i ciągi
// ------------------------------------------------------------------------------------------------

/** Klawisze „wirtualne” (skróty z klawiatury obsługuje widok arkusza). */
export const KEY_MATRIX = '\u0001matrix';
export const KEY_ROW = '\u0001row';
export const KEY_COL = '\u0001col';
/** Transpozycja (Ctrl+Shift+T). */
export const KEY_TR = '\u0001tr';
/** Logiczne „równe” (gruby znak =, Ctrl+=); zwykłe „=” pokazuje wynik. */
export const KEY_EQ = '\u0001eq';
/** Enter w programie: nowa linia. ‖ (Program): nowy program albo nowa linia, gdy kursor jest już w programie. */
export const KEY_LINE = '\u0001line';
export const KEY_PROG = '\u0001prog';
/** Słowa kluczowe programowania (klawisze wirtualne przycisków i skrótów). */
export const KEY_KW: Record<ProgKw, string> = { if: '\u0001kw:if', elseif: '\u0001kw:elseif', alsoif: '\u0001kw:alsoif', else: '\u0001kw:else', while: '\u0001kw:while', for: '\u0001kw:for', break: '\u0001kw:break', continue: '\u0001kw:continue', return: '\u0001kw:return', try: '\u0001kw:try', onerror: '\u0001kw:onerror' };

type ProgNode = Extract<MathNode, { t: 'prog' }>;
/** Najbliższy program nad kursorem i numer jego linii, w której (być może głębiej) stoi kursor. */
function progAround(ed: Ed): { k: number; node: ProgNode; si: number } | null {
  const p = ed.caret.path;
  for (let k = p.length - 2; k >= 0; k -= 2) {
    const n = getSeq(ed.body, p.slice(0, k))?.[p[k]];
    if (n && n.t === 'prog') return { k, node: n, si: p[k + 1] };
  }
  return null;
}
export const inProg = (body: MathNode[], caret: Caret): boolean => progAround({ body, result: false, caret }) !== null;
const opClass = (c: string): string => (isKw(c) ? 'k' : c === LARROW ? 'l' : 'o');
const isOpener = (line: MathNode[]): boolean => line[0]?.t === 'ch' && KW_OPEN.includes(line[0].c);

function toLineEnd(ed: Ed, a: { k: number; node: ProgNode; si: number }): void {
  const c = ed.caret;
  c.path = [...c.path.slice(0, a.k + 1), a.si];
  c.i = a.node.s[a.si].length;
  c.anchor = null;
  c.op = false;
  c.cells = undefined;
}

/** Linia otwierająca blok (if, while, for…) ma pod sobą pustą linię o poziom głębiej, a try – także on error. */
function kwSettle(node: ProgNode, si: number): void {
  const line = node.s[si];
  const kw = line[0]?.t === 'ch' ? line[0].c : '';
  const hasIn = line.some((n) => n.t === 'ch' && n.c === IN_OP);
  if (kw === 'for' && !hasIn) line.push({ id: newId(), t: 'ch', c: IN_OP });
  else if (kw !== 'for' && hasIn) node.s[si] = line.filter((n) => !(n.t === 'ch' && n.c === IN_OP));
  if (!KW_OPEN.includes(kw) || node.lv[si] >= PROG_MAX_LEVEL || node.s.length + 3 > PROG_MAX_LINES) return;
  const lv = node.lv[si];
  if (si + 1 >= node.s.length || node.lv[si + 1] <= lv) {
    if (si + 1 < node.s.length && node.lv[si + 1] === lv && !node.s[si + 1].length && !isOpener(node.s[si + 1])) node.lv[si + 1] = lv + 1; // pusta linia pod instrukcją staje się jej blokiem
    else {
      node.s.splice(si + 1, 0, []);
      node.lv.splice(si + 1, 0, lv + 1);
    }
  }
  if (kw !== 'try') return;
  let j = si + 1;
  while (j < node.s.length && node.lv[j] > lv) j++;
  const l = node.s[j];
  if (j < node.s.length && node.lv[j] === lv && l[0]?.t === 'ch' && l[0].c === 'onerror') return;
  node.s.splice(j, 0, [{ id: newId(), t: 'ch', c: 'onerror' }], []);
  node.lv.splice(j, 0, lv, lv + 1);
}

function insertProg(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  const inner = r ? seq.splice(r[0], r[1] - r[0]) : [];
  const at = r ? r[0] : ed.caret.i;
  seq.splice(at, 0, { id: newId(), t: 'prog', s: [inner], lv: [0] });
  enter(ed, at, 0);
  ed.caret.i = inner.length;
}

/** Największy dozwolony poziom linii `si`: o jeden głębiej niż linia nad nią, jeśli ta otwiera blok; pierwsza linia zawsze ma poziom 0. */
export const progMaxLevel = (node: { s: MathNode[][]; lv: number[] }, si: number): number => (si === 0 ? 0 : Math.min(PROG_MAX_LEVEL, node.lv[si - 1] + (isOpener(node.s[si - 1]) ? 1 : 0)));

type ProgLike = { s: MathNode[][]; lv: number[] };
const kwAt = (node: ProgLike, i: number): string => {
  const f = node.s[i][0];
  return f && f.t === 'ch' && isKw(f.c) ? f.c : '';
};
/** Koniec (wyłącznie) bloku linii `i`: kolejne linie o większym poziomie. */
const bodyEnd = (node: ProgLike, i: number): number => {
  let j = i + 1;
  while (j < node.s.length && node.lv[j] > node.lv[i]) j++;
  return j;
};

/** Szara kreska po prawej: linie `a..b` jednej instrukcji (if z else if/also if/else, while, for, try z on error). */
export interface ProgBar {
  a: number;
  b: number;
}
/** Kreski programu: najpierw cały program (od dwóch linii), potem instrukcje zajmujące co najmniej dwie linie (jednolinijkowe nie mają kreski). */
export function progBars(node: ProgLike): ProgBar[] {
  const n = node.s.length;
  const cont = new Set<number>();
  const out: ProgBar[] = [];
  for (let i = 0; i < n; i++) {
    const k = kwAt(node, i);
    if (!KW_OPEN.includes(k) || cont.has(i)) continue;
    let j = bodyEnd(node, i);
    if (k === 'if' || k === 'elseif' || k === 'alsoif') {
      while (j < n && node.lv[j] === node.lv[i] && ['elseif', 'alsoif', 'else'].includes(kwAt(node, j))) {
        const last = kwAt(node, j) === 'else';
        cont.add(j);
        j = bodyEnd(node, j);
        if (last) break;
      }
    } else if (k === 'try' && j < n && node.lv[j] === node.lv[i] && kwAt(node, j) === 'onerror') {
      cont.add(j);
      j = bodyEnd(node, j);
    }
    if (j - 1 > i) out.push({ a: i, b: j - 1 });
  }
  if (n >= 2) out.unshift({ a: 0, b: n - 1 }); // cały program (nie ma go przy jednej linii)
  return out;
}
/** Kreski obejmujące linię `si`, od zewnętrznej (poziom 0) do wewnętrznej. */
export function progBarsAt(node: ProgLike, si: number, bars: ProgBar[] = progBars(node)): ProgBar[] {
  return bars.filter((b) => b.a <= si && si <= b.b).sort((x, y) => x.a - y.a || y.b - x.b);
}

/** Linia jest jedyną linią bloku swojej instrukcji (dolna linia związana z if/else/for…): nie wolno jej usunąć ani wyprowadzić z bloku. */
function soleBody(node: ProgLike, si: number): boolean {
  return si > 0 && isOpener(node.s[si - 1]) && node.lv[si] > node.lv[si - 1] && (si + 1 >= node.s.length || node.lv[si + 1] <= node.lv[si - 1]);
}

/** Ustawia poziom linii razem z jej blokiem (linie niżej o większym poziomie). Zwraca, czy coś zmieniono. */
function setLevel(node: ProgLike, si: number, d: number): boolean {
  const v = Math.min(progMaxLevel(node, si), Math.max(0, d));
  const old = node.lv[si];
  if (v === old || (v <= node.lv[si > 0 ? si - 1 : 0] && si > 0 && soleBody(node, si))) return false;
  const end = bodyEnd(node, si);
  for (let k = si; k < end; k++) node.lv[k] = Math.min(PROG_MAX_LEVEL, Math.max(0, node.lv[k] + v - old));
  return true;
}

/** Ustawia poziom linii `si` programu `id` (w dozwolonych granicach). */
export function progSetLevel(body: MathNode[], id: string, si: number, d: number): boolean {
  const walk = (seq: MathNode[]): boolean => {
    for (const n of seq) {
      if (n.t === 'ch') continue;
      if (n.t === 'prog' && n.id === id) return si >= 0 && si < n.s.length && setLevel(n, si, d);
      if (n.s.some(walk)) return true;
    }
    return false;
  };
  return walk(body);
}

/** Usuwa instrukcję otwierającą blok razem z jej blokiem (dolna linia nie istnieje bez instrukcji); try zabiera też on error. */
function removeOpener(ed: Ed, node: ProgNode, si: number): void {
  const c = ed.caret;
  let end = bodyEnd(node, si);
  if (kwAt(node, si) === 'try' && end < node.s.length && node.lv[end] === node.lv[si] && kwAt(node, end) === 'onerror') end = bodyEnd(node, end);
  node.s.splice(si, end - si);
  node.lv.splice(si, end - si);
  if (!node.s.length) {
    node.s.push([]);
    node.lv.push(0);
  }
  node.lv[0] = 0;
  const base = c.path.slice(0, c.path.length - 1);
  const to = Math.min(Math.max(si - 1, 0), node.s.length - 1);
  c.path = [...base, to];
  c.i = si > 0 ? node.s[to].length : 0;
  c.anchor = null;
  c.op = false;
  c.lvl = undefined;
}

/**
 * Usuwa węzeł `idx` bieżącej sekwencji. W linii programu słowo kluczowe otwierające blok znika razem z blokiem,
 * a „∈” należące do for nie da się usunąć osobno (zwraca false).
 */
function removeAt(ed: Ed, idx: number): boolean {
  const c = ed.caret;
  const seq = seqOf(ed);
  const n = seq[idx];
  if (n.t === 'ch') {
    const a = progAround(ed);
    const direct = !!a && c.path.length === a.k + 2;
    if (direct && n.c === IN_OP) return false;
    if (direct && idx === 0 && KW_OPEN.includes(n.c)) {
      removeOpener(ed, a!.node, a!.si);
      return true;
    }
  }
  seq.splice(idx, 1);
  if (idx < c.i) c.i--;
  return true;
}

/**
 * Enter w programie: nowa linia. Domyślnie tuż pod bieżącą, na tym samym poziomie (o jeden głębiej po instrukcji otwierającej).
 * Gdy kursor stoi w szczelinie między szarymi kreskami (`lvl`), linia powstaje na tym poziomie za instrukcją, którą ta kreska obejmuje.
 */
export function progAddLine(ed: Ed): boolean {
  const a = progAround(ed);
  if (!a) return false;
  const { node, si } = a;
  const c = ed.caret;
  const lvl = c.lvl;
  c.lvl = undefined;
  if (node.s.length >= PROG_MAX_LINES) return true;
  const bars = progBarsAt(node, si);
  const direct = c.path.length === a.k + 2;
  let at = si + 1;
  let d = Math.min(PROG_MAX_LEVEL, node.lv[si] + (isOpener(node.s[si]) ? 1 : 0));
  if (lvl !== undefined && lvl >= 1 && lvl < bars.length) {
    at = bars[lvl].b + 1;
    d = node.lv[bars[lvl].a];
  } else if (direct && c.i === 0 && c.anchor === null && node.s[si].length) {
    // na początku linii Enter dodaje linię przed nią
    at = si;
    d = node.lv[si];
  }
  node.s.splice(at, 0, []);
  node.lv.splice(at, 0, d);
  c.path = [...c.path.slice(0, a.k + 1), at];
  c.i = 0;
  c.anchor = null;
  c.op = false;
  c.cells = undefined;
  return true;
}

/** Pisanie w szczelinie między kreskami: pusta linia dostaje ten poziom, w innym razie powstaje nowa linia na tym poziomie. */
function resolveLvl(ed: Ed): void {
  const a = progAround(ed);
  const c = ed.caret;
  const d = c.lvl;
  if (!a || d === undefined) {
    c.lvl = undefined;
    return;
  }
  if (!a.node.s[a.si].length && c.path.length === a.k + 2) {
    c.lvl = undefined;
    const S = progBarsAt(a.node, a.si)[d];
    if (S) setLevel(a.node, a.si, a.node.lv[S.a]);
  } else progAddLine(ed);
}

/** Koniec (włącznie) bloku zaczynającego się w linii `a`: linie o poziomie nie mniejszym niż poziom `a`. */
const blockEnd = (node: ProgLike, a: number): number => {
  let b = a;
  while (b + 1 < node.s.length && node.lv[b + 1] >= node.lv[a]) b++;
  return b;
};

/** Backspace / Delete na zaznaczonej kresce bloku: czyści blok do jednej pustej linii (instrukcja zostaje z dolną linią). */
/** Zaznaczone linie programu: od `lines.a` do linii z kursorem, rozszerzone o blok ostatniej linii (instrukcja z dolną linią zaznacza się w całości). */
function lineSpan(ed: Ed): { node: ProgNode; lo: number; hi: number } | null {
  const c = ed.caret;
  const a = progAround(ed);
  if (!c.lines || !a || c.path.length !== a.k + 2) return null;
  return { node: a.node, ...progLineSpan(a.node, c.lines.a, a.si) };
}
/** Zaznaczone linie dla widoku (zakres włącznie). */
export function progLineSpan(node: ProgLike, a: number, si: number): { lo: number; hi: number } {
  let lo = Math.min(a, si);
  let hi = Math.max(a, si);
  const bars = progBars(node).slice(1);
  const n = node.s.length;
  for (let guard = 0; guard < 200; guard++) {
    const l0 = lo;
    const h0 = hi;
    // instrukcja jest zaznaczana w całości: z blokiem (też else if / else) i od jej początku
    for (const b of bars) {
      if (node.lv[b.a] !== node.lv[lo] && node.lv[b.a] !== node.lv[hi]) continue;
      if (node.lv[b.a] === node.lv[lo] && lo > b.a && lo <= b.b) lo = b.a;
      if (node.lv[b.a] === node.lv[hi] && hi >= b.a && hi < b.b) hi = b.b;
    }
    hi = Math.max(hi, bodyEnd(node, hi) - 1);
    // zaznaczenie sięgające poza blok instrukcji obejmuje tę instrukcję (poziomami od środka na zewnątrz)
    let p = lo - 1;
    while (p >= 0 && node.lv[p] >= node.lv[lo]) p--;
    if (p >= 0) {
      const bar = bars.find((x) => x.a === p);
      const end = bar ? bar.b : bodyEnd(node, p) - 1;
      if (hi > end) lo = p;
    }
    if (lo === l0 && hi === h0) break;
  }
  return { lo, hi: Math.min(hi, n - 1) };
}
function dropLines(ed: Ed): void {
  ed.caret.lines = undefined;
  ed.caret.anchor = null;
  ed.caret.i = 0;
}
/** Usuwa zaznaczone linie; dolna linia instrukcji nie znika (zostaje pusta), program ma zawsze co najmniej jedną linię. */
function deleteLines(ed: Ed): boolean {
  const r = lineSpan(ed);
  const c = ed.caret;
  c.lines = undefined;
  if (!r) return false;
  const { node, lo, hi } = r;
  node.s.splice(lo, hi - lo + 1);
  node.lv.splice(lo, hi - lo + 1);
  if (!node.s.length) {
    node.s.push([]);
    node.lv.push(0);
  } else if (lo > 0 && isOpener(node.s[lo - 1]) && (lo >= node.s.length || node.lv[lo] <= node.lv[lo - 1])) {
    node.s.splice(lo, 0, []);
    node.lv.splice(lo, 0, node.lv[lo - 1] + 1);
  }
  node.lv[0] = 0;
  c.path = [...c.path.slice(0, -1), Math.min(lo, node.s.length - 1)];
  c.i = 0;
  c.anchor = null;
  return true;
}

/** Zaznaczenie linii programu między dwoma punktami (mysz): gdy leżą w różnych liniach tego samego programu. */
export function lineSelectionBetween(body: MathNode[], a: Pos, b: Pos): Caret | null {
  let n = 0;
  while (n + 1 < a.path.length && n + 1 < b.path.length && a.path[n] === b.path[n] && a.path[n + 1] === b.path[n + 1]) n += 2;
  if (n + 1 >= a.path.length || n + 1 >= b.path.length || a.path[n] !== b.path[n]) return null;
  const node = getSeq(body, a.path.slice(0, n))?.[a.path[n]];
  if (!node || node.t !== 'prog') return null;
  return { path: b.path.slice(0, n + 2), i: 0, anchor: null, res: false, lines: { a: a.path[n + 1] } };
}

function clearBlock(ed: Ed): void {
  const c = ed.caret;
  const a = progAround(ed);
  c.blk = undefined;
  if (!a) return;
  const si = a.si;
  const b = blockEnd(a.node, si);
  const lv = a.node.lv[si];
  a.node.s.splice(si, b - si + 1, []);
  a.node.lv.splice(si, b - si + 1, lv);
  c.path = [...c.path.slice(0, -1), si];
  c.i = 0;
}

function removeProgLine(ed: Ed, node: ProgNode, si: number, forward: boolean): void {
  const c = ed.caret;
  if (soleBody(node, si)) {
    // dolna linia instrukcji zostaje; kursor wraca do instrukcji
    c.path = [...c.path.slice(0, -1), si - 1];
    c.i = node.s[si - 1].length;
    return;
  }
  node.s.splice(si, 1);
  node.lv.splice(si, 1);
  node.lv[0] = 0;
  const base = c.path.slice(0, -1);
  if (forward && si < node.s.length) {
    c.path = [...base, si];
    c.i = 0;
  } else if (si > 0) {
    c.path = [...base, si - 1];
    c.i = node.s[si - 1].length;
  } else {
    c.path = [...base, 0];
    c.i = 0;
  }
  c.anchor = null;
}

function typeProg(ed: Ed): void {
  if (!progAddLine(ed)) insertProg(ed);
}

function insertKw(ed: Ed, kw: ProgKw): void {
  leaveResult(ed);
  let a = progAround(ed);
  if (!a) {
    insertProg(ed);
    a = progAround(ed)!;
  }
  const line = a.node.s[a.si];
  const first = line[0];
  if (first?.t === 'ch' && isKw(first.c)) first.c = kw;
  else line.unshift({ id: newId(), t: 'ch', c: kw });
  kwSettle(a.node, a.si);
  toLineEnd(ed, a);
  if (kw === 'for' && a.node.s[a.si].length === 2) ed.caret.i = 1; // for ▯ ∈ ▯: kursor w pierwszym polu
}

/** Przyciski „złamanie wiersza” (Equation Break) dla działań + − · ÷. */
export const KEY_BRK: Record<'+' | '-' | '*' | '/', string> = { '+': '\u0001b+', '-': '\u0001b-', '*': '\u0001b*', '/': '\u0001b/' };

type MatNode = Extract<MathNode, { t: 'mat' }>;

/** Macierze otaczające kursor, od najgłębszej: indeks pary w ścieżce, węzeł i numer komórki. */
function matsAround(ed: Ed): { k: number; node: MatNode; si: number }[] {
  const c = ed.caret;
  const out: { k: number; node: MatNode; si: number }[] = [];
  for (let k = c.path.length - 2; k >= 0; k -= 2) {
    const n = getSeq(ed.body, c.path.slice(0, k))?.[c.path[k]];
    if (n && n.t === 'mat') out.push({ k, node: n, si: c.path[k + 1] });
  }
  return out;
}

/** Komórki zaznaczonego prostokąta macierzy o `r` wierszach i `c` kolumnach (od komórki a do b). */
export function cellsBetween(r: number, c: number, a: number, b: number): { r0: number; r1: number; c0: number; c1: number } {
  void r;
  const ra = Math.floor(a / c);
  const rb = Math.floor(b / c);
  const ca = a % c;
  const cb = b % c;
  return { r0: Math.min(ra, rb), r1: Math.max(ra, rb), c0: Math.min(ca, cb), c1: Math.max(ca, cb) };
}

/** Zaznaczony prostokąt komórek (gdy kursor ma zaznaczenie komórek). */
function cellRect(ed: Ed): { k: number; node: MatNode; r0: number; r1: number; c0: number; c1: number } | null {
  const c = ed.caret;
  if (!c.cells || !validCells(ed.body, c)) return null;
  const k = c.path.length - 2;
  const node = getSeq(ed.body, c.path.slice(0, k))![c.path[k]] as MatNode;
  return { k, node, ...cellsBetween(node.r, node.c, c.cells.a, c.path[k + 1]) };
}

/** Zdejmuje zaznaczenie komórek; kursor zostaje w komórce, w której stał (na jej początku albo końcu). */
function dropCells(ed: Ed, atEnd = false): void {
  const c = ed.caret;
  if (!c.cells) return;
  c.cells = undefined;
  c.anchor = null;
  c.i = atEnd ? seqOf(ed).length : 0;
}

/** Zaznaczenie komórek między dwoma punktami wzoru (mysz): gdy leżą w różnych komórkach tej samej macierzy. */
export function cellSelectionBetween(body: MathNode[], a: Pos, b: Pos): Caret | null {
  let n = 0;
  while (n + 1 < a.path.length && n + 1 < b.path.length && a.path[n] === b.path[n] && a.path[n + 1] === b.path[n + 1]) n += 2;
  if (n + 1 >= a.path.length || n + 1 >= b.path.length || a.path[n] !== b.path[n]) return null;
  const node = getSeq(body, a.path.slice(0, n))?.[a.path[n]];
  if (!node || node.t !== 'mat') return null;
  return { path: b.path.slice(0, n + 2), i: 0, anchor: null, res: false, cells: { a: a.path[n + 1] } };
}

/** Zaznaczenie jednej komórki macierzy, w której leży punkt; null, gdy punkt nie jest bezpośrednio w komórce. */
export function singleCellSelection(body: MathNode[], a: Pos): Caret | null {
  if (a.path.length < 2) return null;
  const k = a.path.length - 2;
  const node = getSeq(body, a.path.slice(0, k))?.[a.path[k]];
  if (!node || node.t !== 'mat') return null;
  return { path: a.path, i: 0, anchor: null, res: false, cells: { a: a.path[k + 1] } };
}

/** Shift + strzałka na brzegu komórki albo w pionie: rozszerza zaznaczenie o sąsiednią komórkę. Zwraca false, gdy nie dotyczy. */
export function extendCells(ed: Ed, dir: 'left' | 'right' | 'up' | 'down'): boolean {
  const c = ed.caret;
  if (c.res) return false;
  const m = matsAround(ed)[0];
  if (!m) return false;
  const vertical = dir === 'up' || dir === 'down';
  const direct = c.path.length === m.k + 2;
  if (!vertical) {
    if (!direct) return false;
    const len = seqOf(ed).length;
    if (!c.cells) {
      // cała zawartość komórki (albo pusta komórka) zaznaczona: najpierw zaznaczamy samą komórkę, dopiero kolejne Shift+strzałka rozszerza
      const whole = len === 0 || (c.anchor != null && Math.min(c.anchor, c.i) === 0 && Math.max(c.anchor, c.i) === len);
      if (whole) {
        c.cells = { a: m.si };
        c.anchor = null;
        c.op = false;
        c.i = 0;
        return true;
      }
      if (dir === 'right' ? c.i !== len : c.i !== 0) return false;
    }
  }
  const { node, si } = m;
  const row = Math.floor(si / node.c);
  const col = si % node.c;
  const nr = row + (dir === 'down' ? 1 : dir === 'up' ? -1 : 0);
  const nc = col + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0);
  if (nr < 0 || nr >= node.r || nc < 0 || nc >= node.c) return !!c.cells; // brak sąsiedniej komórki
  const to = nr * node.c + nc;
  const a = c.cells ? c.cells.a : si;
  c.path = [...c.path.slice(0, m.k + 1), to];
  c.i = 0;
  c.anchor = null;
  c.op = false;
  c.cells = { a };
  return true;
}

/** Usuwa zaznaczone komórki: całe wiersze → wiersze, całe kolumny → kolumny, całą macierz → macierz, inaczej czyści zawartość. */
export function deleteCells(ed: Ed): boolean {
  const r = cellRect(ed);
  if (!r) return false;
  const c = ed.caret;
  const { k, node, r0, r1, c0, c1 } = r;
  const matPath = c.path.slice(0, k);
  const ni = c.path[k];
  c.cells = undefined;
  c.anchor = null;
  c.op = false;
  const R = node.r;
  const C = node.c;
  if (r0 === 0 && r1 === R - 1 && c0 === 0 && c1 === C - 1) {
    getSeq(ed.body, matPath)!.splice(ni, 1);
    c.path = matPath;
    c.i = ni;
    return true;
  }
  if (c0 === 0 && c1 === C - 1) {
    node.s = node.s.filter((_, idx) => {
      const rr = Math.floor(idx / C);
      return rr < r0 || rr > r1;
    });
    node.r = R - (r1 - r0 + 1);
    c.path = [...matPath, ni, Math.min(r0, node.r - 1) * C];
  } else if (r0 === 0 && r1 === R - 1) {
    node.s = node.s.filter((_, idx) => {
      const cc = idx % C;
      return cc < c0 || cc > c1;
    });
    node.c = C - (c1 - c0 + 1);
    c.path = [...matPath, ni, Math.min(c0, node.c - 1)];
  } else {
    for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) node.s[rr * C + cc] = [];
    c.path = [...matPath, ni, r0 * C + c0];
  }
  c.i = 0;
  return true;
}

export const inMatrix = (body: MathNode[], caret: Caret): boolean => matsAround({ body, result: false, caret }).length > 0;

/** Strzałki góra/dół: ta sama kolumna w sąsiednim wierszu najbliższej macierzy; false = nie ma dokąd (wyjście z pola). */
export function matVertical(ed: Ed, dir: -1 | 1): boolean {
  const c = ed.caret;
  if (c.res) return false;
  c.cells = undefined;
  for (const m of matsAround(ed)) {
    const row = Math.floor(m.si / m.node.c);
    const col = m.si % m.node.c;
    const nr = row + dir;
    if (nr < 0 || nr >= m.node.r) continue;
    const direct = c.path.length === m.k + 2;
    const si = nr * m.node.c + col;
    c.path = [...c.path.slice(0, m.k + 1), si];
    c.i = direct ? Math.min(c.i, m.node.s[si].length) : 0;
    c.anchor = null;
    c.op = false;
    return true;
  }
  return false;
}

function insertMatrix(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  const inner = r ? seq.splice(r[0], r[1] - r[0]) : [];
  const at = r ? r[0] : ed.caret.i;
  seq.splice(at, 0, { id: newId(), t: 'mat', r: 1, c: 1, s: [inner] });
  enter(ed, at, 0);
  ed.caret.i = inner.length;
}

/** Shift+Enter: nowy wiersz pod bieżącym; kursor w nowym wierszu, w tej samej kolumnie. */
function matAddRow(ed: Ed): boolean {
  const m = matsAround(ed)[0];
  if (!m) return false;
  const { node, si } = m;
  if (node.r >= MAT_MAX) return true;
  const col = si % node.c;
  const at = (Math.floor(si / node.c) + 1) * node.c;
  node.s.splice(at, 0, ...Array.from({ length: node.c }, () => [] as MathNode[]));
  node.r++;
  ed.caret.path = [...ed.caret.path.slice(0, m.k + 1), at + col];
  ed.caret.i = 0;
  ed.caret.anchor = null;
  ed.caret.op = false;
  return true;
}

/** Shift+Spacja: nowa kolumna z prawej strony bieżącej; kursor w nowej kolumnie, w tym samym wierszu. */
function matAddCol(ed: Ed): boolean {
  const m = matsAround(ed)[0];
  if (!m) return false;
  const { node, si } = m;
  if (node.c >= MAT_MAX) return true;
  const row = Math.floor(si / node.c);
  const col = si % node.c;
  const out: MathNode[][] = [];
  for (let r = 0; r < node.r; r++)
    for (let c = 0; c < node.c; c++) {
      out.push(node.s[r * node.c + c]);
      if (c === col) out.push([]);
    }
  node.s = out;
  node.c++;
  ed.caret.path = [...ed.caret.path.slice(0, m.k + 1), row * node.c + col + 1];
  ed.caret.i = 0;
  ed.caret.anchor = null;
  ed.caret.op = false;
  return true;
}

/** Czy kursor stoi bezpośrednio w indeksie macierzowym [ ] (tam przecinek jest zwykłym separatorem indeksów). */
function inIdx(ed: Ed): boolean {
  const p = ed.caret.path;
  if (p.length < 2) return false;
  const par = getSeq(ed.body, p.slice(0, -2));
  const n = par?.[p[p.length - 2]];
  if (n?.t === 'idx') return true;
  // nawias tuż za nazwą to lista argumentów funkcji f(x, y): przecinek jest tam zwykłym separatorem
  return n?.t === 'paren' && !!par && nameBefore(par, p[p.length - 2]);
}

/** Czy tuż przed pozycją `i` kończy się nazwa (litera na początku, ewentualnie z indeksem dolnym), a nie liczba. */
function nameBefore(seq: MathNode[], i: number): boolean {
  let j = i - 1;
  if (j >= 0 && seq[j].t === 'sub') j--;
  const plain = (n: MathNode | undefined): n is Extract<MathNode, { t: 'ch' }> => !!n && n.t === 'ch' && !isOp(n) && n.c !== TR && n.c !== FACT;
  if (j < 0 || !plain(seq[j])) return false;
  while (j > 0 && plain(seq[j - 1])) j--;
  const c0 = (seq[j] as Extract<MathNode, { t: 'ch' }>).c;
  return !(c0 >= '0' && c0 <= '9') && c0 !== '.';
}

function insertIdx(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  const inner = r ? seq.splice(r[0], r[1] - r[0]) : [];
  const at = r ? r[0] : ed.caret.i;
  seq.splice(at, 0, mkStruct('idx', [inner]));
  enter(ed, at, 0);
  ed.caret.i = inner.length;
}

/** „]” wychodzi z najbliższego indeksu. */
function closeIdx(ed: Ed): boolean {
  const c = ed.caret;
  c.anchor = null;
  for (let k = c.path.length - 2; k >= 0; k -= 2) {
    const n = getSeq(ed.body, c.path.slice(0, k))![c.path[k]];
    if (n.t === 'idx') {
      const ni = c.path[k];
      c.path = c.path.slice(0, k);
      c.i = ni + 1;
      return true;
    }
  }
  return false;
}

/** Przecinek: w indeksie zwykły separator, poza nim zaczyna ciąg  a, □ .. □  (drugi wyraz i granica zostają jako puste miejsca). */
function insertComma(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  if (r) {
    ed.caret.i = r[1];
    ed.caret.anchor = null;
  }
  const i = ed.caret.i;
  const ch = (c: string): MathNode => ({ id: newId(), t: 'ch', c });
  if (inIdx(ed)) {
    seq.splice(i, 0, ch(','));
    ed.caret.i = i + 1;
  } else {
    seq.splice(i, 0, ch(','), ch('..'));
    ed.caret.i = i + 1; // między przecinkiem a „..” – na pustym miejscu drugiego wyrazu
  }
}

/** Kropka: druga kropka z rzędu tworzy „..” (ciąg liczb całkowitych a..b); poza tym zwykła kropka dziesiętna. */
function insertDot(ed: Ed): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  if (!r) {
    const prev = seq[ed.caret.i - 1];
    if (prev && prev.t === 'ch' && prev.c === '.') {
      prev.c = '..';
      return;
    }
  }
  insertChar(ed, '.');
}

/** Wyrażenie (operand) wokół kursora: [from, to) ograniczone działaniami; znak − przed liczbą należy do niej. */
function operandAround(seq: MathNode[], i: number): [number, number] {
  let from = i;
  while (from > 0 && !isOp(seq[from - 1])) from--;
  if (from > 0 && isUnary(seq, from - 1)) from--;
  let to = i;
  if (to < seq.length && isUnary(seq, to)) to++;
  while (to < seq.length && !isOp(seq[to])) to++;
  return [from, to];
}

/**
 * Nawiasy bez zaznaczenia:
 *  – kursor z lewej strony wyrażenia: „(” obejmuje wyrażenie, „)” stawia przed nim nawias z pustym miejscem;
 *  – kursor z prawej strony wyrażenia: „)” obejmuje wyrażenie, „(” stawia za nim nawias z pustym miejscem.
 */
function typeParen(ed: Ed, open: boolean): void {
  leaveResult(ed);
  const c = ed.caret;
  const seq = seqOf(ed);
  const hasSel = !!selRange(c);
  const [from, to] = operandAround(seq, c.i);
  const left = from < c.i;
  const right = c.i < to;
  // czy kursor jest wewnątrz nawiasu (na dowolnej głębokości): wtedy „)” po wyrażeniu zamyka ten nawias
  let inParen = false;
  for (let k = c.path.length - 2; k >= 0; k -= 2) if (getSeq(ed.body, c.path.slice(0, k))![c.path[k]].t === 'paren') inParen = true;
  if (!hasSel && open && right && !left) {
    const inner = seq.splice(c.i, to - c.i);
    seq.splice(c.i, 0, mkStruct('paren', [inner]));
    c.i++;
    return;
  }
  if (!hasSel && !open) {
    if (left && !right && !inParen) {
      const inner = seq.splice(from, c.i - from);
      seq.splice(from, 0, mkStruct('paren', [inner]));
      c.i = from + 1;
      return;
    }
    if (right && !left) {
      seq.splice(c.i, 0, mkStruct('paren', [[]]));
      enter(ed, c.i, 0);
      return;
    }
  }
  // „)” bez nawiasu do zamknięcia robi to samo co „(”: pusty nawias z kursorem w środku
  if (open || !inParen) insertWrap(ed, 'paren');
  else closeParen(ed);
}

function closeParen(ed: Ed, kind: 'paren' | 'det' = 'paren'): void {
  const c = ed.caret;
  c.anchor = null;
  for (let k = c.path.length - 2; k >= 0; k -= 2) {
    const n = getSeq(ed.body, c.path.slice(0, k))![c.path[k]];
    if (n.t === kind) {
      const ni = c.path[k];
      c.path = c.path.slice(0, k);
      c.i = ni + 1;
      return;
    }
  }
}

/**
 * Wyznacznik / wartość bezwzględna (klawisz „|”): jak nawias – przy kursorze z prawej strony wyrażenia obejmuje je,
 * z lewej strony obejmuje wyrażenie za kursorem, na końcu zawartości istniejącej kreski wychodzi z niej.
 */
function typeDet(ed: Ed): void {
  leaveResult(ed);
  const c = ed.caret;
  const seq = seqOf(ed);
  const p = c.path;
  const hasSel = !!selRange(c);
  if (!hasSel && p.length >= 2 && c.i === seq.length && getSeq(ed.body, p.slice(0, -2))![p[p.length - 2]].t === 'det') {
    closeParen(ed, 'det');
    return;
  }
  const [from, to] = operandAround(seq, c.i);
  const left = from < c.i;
  const right = c.i < to;
  if (!hasSel && left && !right) {
    const inner = seq.splice(from, c.i - from);
    seq.splice(from, 0, mkStruct('det', [inner]));
    c.i = from + 1;
    return;
  }
  if (!hasSel && right && !left) {
    const inner = seq.splice(c.i, to - c.i);
    seq.splice(c.i, 0, mkStruct('det', [inner]));
    c.i++;
    return;
  }
  insertWrap(ed, 'det');
}

function insertAssign(ed: Ed): void {
  leaveResult(ed);
  // z indeksu macierzowego albo listy argumentów funkcji (także zagnieżdżonych) definicja wyskakuje na zewnątrz: „A[i,j]” + „:=”, „f(x, y)” + „:=”
  const c0 = ed.caret;
  let outer = -1;
  for (let k = c0.path.length - 2; k >= 0; k -= 2) {
    const par = getSeq(ed.body, c0.path.slice(0, k))!;
    const n = par[c0.path[k]];
    if (n.t === 'idx' || (n.t === 'paren' && nameBefore(par, c0.path[k]))) outer = k;
  }
  if (outer >= 0 && outer === 0) {
    const ni = c0.path[0];
    ed.caret = { path: [], i: ni + 1, anchor: null, res: false };
  }
  if (ed.caret.path.length || ed.body.some((n) => n.t === 'ch' && n.c === ':=')) return;
  const rs = selRange(ed.caret);
  if (rs) {
    ed.caret.i = rs[1];
    ed.caret.anchor = null;
  }
  if (ed.caret.i === 0) return;
  ed.body.splice(ed.caret.i, 0, { id: newId(), t: 'ch', c: ':=' });
  ed.caret.i++;
}

function setResult(ed: Ed): void {
  if (!ed.body.length) return;
  ed.result = true;
  ed.caret = caretAtEnd(ed.body, true);
}

/** Czy znak może być częścią nazwy / liczby wpisywanej wprost. */
function plainChar(k: string): boolean {
  if ([...k].length !== 1) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(k)) return false;
  return !'/^()=:\\"_,[]{}|ᵀ<>≤≥≠∧∨¬←∈'.includes(k);
}

/** Priorytet działania w zaznaczeniu: ∨ < ∧ < porównania < + − < reszta; „:=”, przecinek i „..” są najsłabsze. */
const prec = (c: string): number => (c === '∨' ? 1 : c === '∧' ? 2 : isCmp(c) ? 3 : c === '+' || c === '-' || c === BRK + '+' || c === BRK + '-' ? 4 : c === ':=' || c === ',' || c === '..' || isProgCh(c) ? 0 : 5);
/**
 * Czy zaznaczenie trzeba ująć w nawias, gdy za nim wpisujemy działanie `c`: tak, gdy w środku jest działanie o niższym
 * priorytecie (a+b)·, (a<b)∧; plus i minus nie wymagają nawiasu wokół iloczynów, a porównania i ∧ ∨ – wokół sum.
 */
function needsParen(c: string, sel: MathNode[]): boolean {
  const ops = sel.filter((n): n is Extract<MathNode, { t: 'ch' }> => n.t === 'ch' && isOp(n));
  if (!ops.length || isProgCh(c)) return false;
  if (isRel(c)) return ops.some((n) => prec(n.c) < prec(c));
  if (c === '+' || c === '-' || c === BRK + '+' || c === BRK + '-') return ops.some((n) => isRel(n.c));
  return true;
}

/**
 * Znak wpisany przy zaznaczeniu nie kasuje zaznaczenia: kursor trafia za nie (a zaznaczenie wieloskładnikowe
 * jest ujmowane w nawias, gdy działanie wiąże mocniej). Działanie bez operandu zostawia puste miejsce (□).
 */
function insertChar(ed: Ed, c: string): void {
  leaveResult(ed);
  const seq = seqOf(ed);
  const r = selRange(ed.caret);
  if (r) {
    if (needsParen(c, seq.slice(r[0], r[1]))) {
      const inner = seq.splice(r[0], r[1] - r[0], mkStruct('paren', [seq.slice(r[0], r[1])]));
      void inner;
      ed.caret.i = r[0] + 1;
    } else ed.caret.i = r[1];
    ed.caret.anchor = null;
  }
  const i = ed.caret.i;
  seq.splice(i, 0, { id: newId(), t: 'ch', c });
  ed.caret.i = i + 1;
}

/**
 * Obsługa wpisanego znaku (klawiatura, wklejanie, przyciski paska). Zwraca false, gdy znak nie ma znaczenia we wzorze.
 */
const OP_TARGET: Record<string, OpKind> = {
  '+': '+',
  '-': '-',
  '−': '-',
  '–': '-',
  '*': '*',
  '×': '*',
  '·': '*',
  '/': 'frac',
  '÷': 'frac',
  '^': 'sup',
  '\\': 'sqrt',
  ':': ':=',
  [KEY_BRK['+']]: '↲+' as OpKind,
  [KEY_BRK['-']]: '↲-' as OpKind,
  [KEY_BRK['*']]: '↲*' as OpKind,
  [KEY_BRK['/']]: '↲/' as OpKind,
  '<': '<',
  '>': '>',
  '≤': '≤',
  '≥': '≥',
  '≠': '≠',
  '∧': '∧',
  '∨': '∨',
  [KEY_EQ]: EQ,
  '{': LARROW,
  '}': 'if',
  ...Object.fromEntries(Object.entries(KEY_KW).map(([k, v]) => [v, k as ProgKw])),
};

type OpKind = '+' | '-' | '*' | ':=' | 'frac' | 'sup' | 'sqrt' | 'tr' | '↲+' | '↲-' | '↲*' | '↲/' | CmpOp | LogicOp | ProgKw | typeof LARROW;
/** Klawisze zamieniające nawias na wyznacznik i odwrotnie. */
const PAREN_TARGET: Record<string, 'paren' | 'det'> = { '(': 'paren', ')': 'paren', '|': 'det' };

/**
 * Zamiana edytowanego symbolu działania na dowolny inny (plus, minus, mnożenie, kreska ułamka, potęga, pierwiastek,
 * znak definicji). Lewy i prawy operand są zachowane; przy pierwiastku stopień jest lewym operandem
 * (3√4 → 3+4). Puste miejsca zostają puste. Edycja symbolu trwa na nowym znaku.
 */
function convertOp(ed: Ed, to: OpKind | 'paren' | 'det'): boolean {
  const c = ed.caret;
  const seq = seqOf(ed);
  const n = seq[c.i];
  if (!n) return false;
  // nawias ↔ wyznacznik: ta sama zawartość, inny rodzaj nawiasu
  if (n.t === 'paren' || n.t === 'det') {
    if (to !== 'paren' && to !== 'det') return false;
    if (n.t !== to) seq[c.i] = { id: n.id, t: to, s: n.s };
    return true;
  }
  if (to === 'paren' || to === 'det') return false;
  const sym = to === 'tr' ? TR : to;
  let from: number;
  let end: number;
  let L: MathNode[];
  let R: MathNode[];
  if (n.t === 'ch') {
    // słowa kluczowe, ← ∈ i zwykłe działania zamieniają się tylko w obrębie swojej grupy
    if (opClass(n.c) !== opClass(sym)) return false;
    if (isKw(sym) || to === LARROW) {
      n.c = sym;
      const a = progAround(ed);
      if (a && ed.caret.path.length === a.k + 2) kwSettle(a.node, a.si);
      return true;
    }
    if (to === '+' || to === '-' || to === '*' || to === ':=' || to === 'tr' || isBrk(to) || isRel(to)) {
      // zwykła zamiana znaku: operandy zostają na miejscu
      if (to === ':=' && (c.path.length || ed.body.some((x) => x !== n && x.t === 'ch' && x.c === ':='))) return true;
      n.c = sym;
      return true;
    }
    // przejście na ułamek / pierwiastek / potęgę: czynnik przed znakiem i czynnik za nim
    from = factorStart(seq, c.i);
    end = afterFactor(seq, c.i + 1);
    L = seq.slice(from, c.i);
    R = seq.slice(c.i + 1, end);
  } else if (n.t === 'sup') {
    from = factorStart(seq, c.i);
    end = c.i + 1;
    L = seq.slice(from, c.i);
    R = n.s[0];
  } else if (n.t === 'frac' || n.t === 'sqrt') {
    from = c.i;
    end = c.i + 1;
    L = n.s[0];
    R = n.s[1];
  } else return false;
  if (to === ':=' && (c.path.length || ed.body.some((x) => x !== n && x.t === 'ch' && x.c === ':='))) return true;
  const ch = (v: string): MathNode => ({ id: newId(), t: 'ch', c: v });
  let out: MathNode[];
  let at = from;
  if (to === 'frac' || to === 'sqrt') out = [mkStruct(to, [L, R])];
  else if (to === 'sup') {
    out = [...L, mkStruct('sup', [R])];
    at = from + L.length;
  } else {
    out = [...L, ch(sym), ...R];
    at = from + L.length;
  }
  seq.splice(from, end - from, ...out);
  c.i = at;
  c.op = true;
  c.anchor = null;
  return true;
}

/** Czy kursor stoi bezpośrednio w indeksie dolnym (tam wolno tylko litery i cyfry). */
function inSub(ed: Ed): boolean {
  const p = ed.caret.path;
  if (p.length < 2) return false;
  const parent = getSeq(ed.body, p.slice(0, -2))?.[p[p.length - 2]];
  return !!parent && parent.t === 'sub';
}

const NO_OPERAND = ['else', 'break', 'continue', 'try', 'onerror'];
export function typeKey(ed: Ed, key: string): boolean {
  if (ed.caret.lines) deleteLines(ed); // pisanie zastępuje zaznaczone linie
  if (ed.caret.blk) return true; // zaznaczona kreska bloku: tylko Backspace/Delete i strzałki
  if (ed.caret.lvl !== undefined && key !== KEY_LINE && key !== KEY_PROG && key !== ']') resolveLvl(ed);
  {
    // else, break, continue, try i on error nie mają miejsca na nic z prawej strony
    const a = progAround(ed);
    const first = a && ed.caret.path.length === a.k + 2 ? a.node.s[a.si][0] : undefined;
    if (first && first.t === 'ch' && NO_OPERAND.includes(first.c) && key !== KEY_LINE && key !== KEY_PROG && key !== ']' && key !== '}' && !Object.values(KEY_KW).includes(key)) return true;
  }
  if (ed.caret.cells) dropCells(ed, true);
  // znak spoza liter/cyfr (także + − ·) kończy indeks dolny: a_1+b, a_1:3
  if (inSub(ed) && key !== ' ' && (!plainChar(key) || '+-*×·−–'.includes(key))) {
    const p = ed.caret.path;
    ed.caret.anchor = null;
    ed.caret.i = p[p.length - 2] + 1;
    ed.caret.path = p.slice(0, -2);
  }
  if (ed.caret.op) {
    const cur = seqOf(ed)[ed.caret.i];
    const paren = !!cur && (cur.t === 'paren' || cur.t === 'det');
    // zaznaczone < albo > i klawisz = → ≤ albo ≥ (jak w Mathcadzie)
    if (key === '=' && cur?.t === 'ch' && (cur.c === '<' || cur.c === '>')) {
      cur.c = cur.c === '<' ? '≤' : '≥';
      return true;
    }
    const to = cur?.t === 'mat' ? undefined : paren ? PAREN_TARGET[key] : key === KEY_TR ? 'tr' : OP_TARGET[key];
    if (to && convertOp(ed, to)) return true;
    clearOp(ed);
  }
  switch (key) {
    case '/':
    case '÷':
      insertFraction(ed);
      return true;
    case '^':
      insertSup(ed);
      return true;
    case '(':
      typeParen(ed, true);
      return true;
    case ')':
      typeParen(ed, false);
      return true;
    case '|':
      typeDet(ed);
      return true;
    case KEY_TR:
      insertChar(ed, TR);
      return true;
    case '!':
      insertChar(ed, FACT);
      return true;
    case '\\':
      insertWrap(ed, 'sqrt');
      return true;
    case ':':
      insertAssign(ed);
      return true;
    case '..':
      // przycisk „1..n”: to samo co dwie kropki z klawiatury
      insertDot(ed);
      insertDot(ed);
      return true;
    case '=': {
      // < albo > tuż przed kursorem + = → ≤ albo ≥ (a nie wynik)
      const prev = seqOf(ed)[ed.caret.i - 1];
      if (!ed.caret.res && !selRange(ed.caret) && prev?.t === 'ch' && (prev.c === '<' || prev.c === '>')) {
        prev.c = prev.c === '<' ? '≤' : '≥';
        return true;
      }
      setResult(ed);
      return true;
    }
    case '<':
    case '>':
    case '≤':
    case '≥':
    case '≠':
    case '∧':
    case '∨':
    case NOT:
      insertChar(ed, key);
      return true;
    case ' ':
      return false;
    case ',':
      insertComma(ed);
      return true;
    case '.':
      insertDot(ed);
      return true;
    case '[':
      insertIdx(ed);
      return true;
    case ']':
      if (!closeIdx(ed)) typeProg(ed);
      return true;
    case KEY_PROG:
      typeProg(ed);
      return true;
    case KEY_LINE: {
      const a = progAround(ed);
      if (a && ed.caret.lvl !== undefined && !a.node.s[a.si].length) resolveLvl(ed);
      else if (!progAddLine(ed)) return false;
      return true;
    }
    case '{':
    case '←':
      insertChar(ed, LARROW);
      return true;
    case '}':
      insertKw(ed, 'if');
      return true;
    case KEY_EQ:
      insertChar(ed, EQ);
      return true;
    case KEY_MATRIX:
      insertMatrix(ed);
      return true;
    case KEY_ROW:
      return matAddRow(ed);
    case KEY_COL:
      return matAddCol(ed);
    case '_':
      insertSub(ed);
      return true;
    case '×':
    case '·':
    case '*':
      insertChar(ed, '*');
      return true;
    case '−':
    case '–':
    case '-':
      insertChar(ed, '-');
      return true;
    case '+':
      insertChar(ed, '+');
      return true;
    case KEY_BRK['+']:
    case KEY_BRK['-']:
    case KEY_BRK['*']:
    case KEY_BRK['/']:
      insertChar(ed, BRK + key[2]);
      return true;
    default: {
      const kw = (Object.keys(KEY_KW) as ProgKw[]).find((k) => KEY_KW[k] === key);
      if (kw) {
        insertKw(ed, kw);
        return true;
      }
    }
      if (!plainChar(key)) return false;
      insertChar(ed, key);
      return true;
  }
}

/**
 * Spacja: zaznaczenie coraz większego obszaru. Najpierw operand przed kursorem, potem kolejne działania w lewo,
 * po zaznaczeniu całego ciągu – otaczająca struktura i tak dalej; po zaznaczeniu całego wzoru wraca do stanu
 * początkowego (`origin`).
 */
export function growSelection(ed: Ed, origin: Caret | null): boolean {
  dropCells(ed, true);
  clearOp(ed, false);
  const c = ed.caret;
  if (c.res) return false;
  const seq = seqOf(ed);
  const len = seq.length;
  const r = selRange(c);
  const set = (lo: number, hi: number): boolean => {
    c.anchor = lo;
    c.i = hi;
    return false;
  };
  const goUp = (): boolean => {
    if (c.path.length) {
      const ni = c.path[c.path.length - 2];
      c.path = c.path.slice(0, -2);
      // potęga zaznacza się razem ze swoją podstawą (a^2, nie samo ^2)
      const up = seqOf(ed);
      return set(isPost(up[ni]) ? operandStart(up, ni) : ni, ni + 1);
    }
    if (origin) ed.caret = JSON.parse(JSON.stringify(origin));
    else c.anchor = null;
    return true;
  };
  if (!r) {
    if (len === 0) return goUp();
    const j = factorStart(seq, c.i);
    if (j < c.i) {
      let k = c.i;
      while (k < len && isPost(seq[k])) k++;
      return set(j, k);
    }
    const k = factorEnd(seq, c.i);
    if (k > c.i) return set(c.i, k);
    return set(0, len);
  }
  const [lo0, hi] = r;
  if (lo0 === 0 && hi === len) return goUp();
  if (lo0 === 0) return set(0, len);
  let lo = isOp(seq[lo0 - 1]) ? operandStart(seq, lo0 - 1) : operandStart(seq, lo0);
  if (lo === lo0) lo = 0;
  return set(lo, hi);
}

// ------------------------------------------------------------------------------------------------
// Zaznaczanie myszą
// ------------------------------------------------------------------------------------------------

/**
 * Zaznaczenie między dwoma punktami wzoru. Gdy leżą w różnych ciągach, zaznaczenie obejmuje całe struktury
 * w najbliższym wspólnym ciągu.
 */
export function selectionBetween(a: Pos, b: Pos): Caret {
  let n = 0;
  while (n + 1 < a.path.length && n + 1 < b.path.length && a.path[n] === b.path[n] && a.path[n + 1] === b.path[n + 1]) n += 2;
  const path = a.path.slice(0, n);
  // klucz porządkowy: pozycja w ciągu wspólnym; punkt wewnątrz struktury leży „w połowie” jej węzła
  const key = (p: Pos): number => (p.path.length > n ? p.path[n] + 0.5 : p.i);
  const ka = key(a);
  const kb = key(b);
  const fwd = ka <= kb;
  const edge = (p: Pos, k: number, isStart: boolean): number => (p.path.length > n ? (isStart ? p.path[n] : p.path[n] + 1) : p.i);
  let ia: number;
  let ib: number;
  if (ka === kb && (a.path.length > n || b.path.length > n)) {
    // oba punkty w tej samej strukturze: cała struktura
    ia = a.path[n];
    ib = a.path[n] + 1;
  } else {
    ia = edge(a, ka, fwd);
    ib = edge(b, kb, !fwd);
  }
  return { path, i: ib, anchor: ia === ib ? null : ia, res: false };
}
