/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { MathNode } from '../core/Worksheet.ts';
import { isBrk, isCmp, isLogic, isKw, EQ, NOT, LARROW, IN_OP, KW_TEXT, KW_OPEN } from '../core/Worksheet.ts';
import type { IdKind, NumView, ResMat, ResultView } from '../core/MathEval.ts';
import type { Caret } from '../core/MathEdit.ts';
import { progBars, progBarsAt, progLineSpan, seqKey, slotsOf, cellsBetween, TR, FACT, nodesToText, isEditOp } from '../core/MathEdit.ts';

interface Ctx {
  kinds: Map<string, IdKind> | undefined;
  caret: Caret | null;
  /** korzeń kluczy ciągów: „r” (wzór) albo „u” (jednostka wyniku) */
  root: string;
  /** zapis jednostki: nazwy są jednostkami */
  unit?: boolean;
  /** węzły, w których wystąpił błąd obliczeń (czerwone) */
  errIds?: Set<string>;
}

const caretEl = <span key="caret" className="mcaret" />;
/** Znacznik podziału wiersza w ciągu elementów (złamanie wiersza). */
const LINE_BREAK = { lineBreak: true } as unknown as React.ReactNode;
const BRK_GLYPH: Record<string, string> = { '+': '+', '-': '−', '*': '·', '/': '÷' };

/** Złamanie wiersza: ↲ na końcu wiersza i znak działania na początku następnego. Zwraca oba człony. */
function renderBreak(n: Extract<MathNode, { t: 'ch' }>, idx: number, cx: Ctx, sel: boolean, opEdit: boolean): React.ReactNode[] {
  let cls = 'mc mbrk-part';
  if (sel) cls += ' msel';
  if (opEdit) cls += ' mopedit';
  if (cx.errIds?.has(n.id)) cls += ' merr-obj';
  return [
    <span key={n.id} data-ni={idx} data-opidx={idx} className={`${cls} mbrk`}>
      ↲
    </span>,
    LINE_BREAK,
    <span key={n.id + 'o'} data-opidx={idx} className={`${cls} mbrk-op ${n.c[1] === '*' ? 'mmul' : 'mop'}`}>
      {BRK_GLYPH[n.c[1]]}
    </span>,
  ];
}

const pathEq = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

function renderChar(n: Extract<MathNode, { t: 'ch' }>, idx: number, cx: Ctx, sel: boolean, prev?: MathNode, opEdit = false): React.ReactNode {
  const c = n.c;
  let cls = 'mc';
  let txt = c;
  if (c === '+' || c === '-') {
    cls += ' mop';
    if (c === '-') txt = '−';
  } else if (c === '*') {
    cls += ' mmul';
    txt = '·';
  } else if (c === ':=') {
    cls += ' massign';
    txt = ':=';
  } else if (c === EQ) {
    // logiczne „równe”: gruby znak =
    cls += ' mcmp meq';
    txt = '=';
  } else if (isCmp(c) || isLogic(c)) {
    cls += ' mcmp';
  } else if (c === NOT) {
    cls += ' mnot';
  } else if (isKw(c)) {
    // słowo kluczowe programu: pogrubione, proste (if, else if, on error…)
    cls += ' mkw';
    txt = KW_TEXT[c];
  } else if (c === LARROW || c === IN_OP) {
    cls += ' mcmp';
  } else if (c === ',') {
    cls += ' msep';
  } else if (c === '..') {
    cls += ' mrng';
  } else if (c === FACT) {
    cls += ' mfact';
  } else if (c === TR) {
    cls += ' mtr';
    txt = 'T';
  } else {
    const k = cx.kinds?.get(n.id) ?? (cx.unit ? 'unit' : undefined);
    if (k) cls += ` k-${k}`;
    // jednostka urojona (2i): prosty tekst, bez przerwy po liczbie
    if (/\p{L}/u.test(c) && k !== 'im') cls += ' ml';
    // mała przerwa między liczbą a następującą po niej nazwą (2 m)
    if (k !== 'im' && !/^[0-9.]$/.test(c) && prev && prev.t === 'ch' && /^[0-9.]$/.test(prev.c)) cls += ' mgap';
  }
  if (sel) cls += ' msel';
  if (opEdit) cls += ' mopedit';
  if (cx.errIds?.has(n.id)) cls += ' merr-obj';
  return (
    <span key={n.id} data-ni={idx} {...(isEditOp(n) ? { 'data-opidx': idx } : {})} className={cls}>
      {txt}
    </span>
  );
}

function renderSeq(nodes: MathNode[], path: number[], cx: Ctx, owner = false): React.ReactNode {
  const key = seqKey(path, cx.root);
  const c = cx.caret && !cx.caret.res && pathEq(cx.caret.path, path) ? cx.caret : null;
  const lo = c && c.anchor !== null ? Math.min(c.anchor, c.i) : -1;
  const hi = c && c.anchor !== null ? Math.max(c.anchor, c.i) : -1;
  const slots = slotsOf(nodes);
  const out: React.ReactNode[] = [];
  const errAt = (k: number): boolean => !!cx.errIds && k >= 0 && k < nodes.length && cx.errIds.has(nodes[k].id);
  /** Przerwa przed węzłem `idx`: placeholder (gdy brakuje operandu) zamieniany na kursor tej samej szerokości, albo zwykły kursor. */
  const gap = (idx: number): void => {
    const here = !!c && !c.op && c.i === idx && c.lvl === undefined && !c.blk;
    if (slots.has(idx)) {
      const block = here && c.anchor === null;
      const bad = !!cx.errIds && (owner || errAt(idx - 1) || errAt(idx));
      out.push(<span key={`s${idx}`} data-slot={idx} className={`mph${block ? ' mph-caret' : ''}${bad ? ' merr-obj' : ''}`} />);
      if (here && !block) out.push(caretEl);
    } else if (here) out.push(caretEl);
  };
  /** liczba elementów `out` do znaku „:=” włącznie: dalsze wiersze złamanego wzoru zaczynają się pod tym, co stoi za definicją */
  let assignEnd = -1;
  nodes.forEach((n, idx) => {
    gap(idx);
    const sel = idx >= lo && idx < hi;
    const opEd = !!c && c.op === true && c.i === idx;
    if (n.t === 'ch' && isBrk(n.c)) {
      out.push(...renderBreak(n, idx, cx, sel, opEd));
      return;
    }
    if (n.t === 'ch') {
      out.push(renderChar(n, idx, cx, sel, nodes[idx - 1], opEd));
      if (n.c === ':=' && assignEnd < 0) assignEnd = out.length;
      return;
    }
    const bad = !!cx.errIds?.has(n.id);
    const sub = (si: number) => renderSeq(n.s[si], [...path, idx, si], cx, bad);
    const cls = (sel ? ' msel' : '') + (bad ? ' merr-obj' : '');
    const ped = opEd ? ' mopedit' : '';
    switch (n.t) {
      case 'frac':
        out.push(
          <span key={n.id} data-ni={idx} className={`mfrac${cls}`}>
            {sub(0)}
            <span data-opidx={idx} className={`mfbar${ped}`} />
            {sub(1)}
          </span>,
        );
        break;
      case 'sup':
        out.push(
          <span key={n.id} data-ni={idx} className={`msup-w${cls}`}>
            <span className="msup">
              {sub(0)}
              <span data-opidx={idx} className={`mhat${ped}`} aria-hidden>
                <svg viewBox="0 0 10 6" preserveAspectRatio="none">
                  <path d="M0.8 5.2 L5 0.9 L9.2 5.2" fill="none" stroke="currentColor" strokeWidth="1.4" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </span>
          </span>,
        );
        break;
      case 'sqrt':
        out.push(
          <span key={n.id} data-ni={idx} className={`msqrt${cls}`}>
            <span className={`msq-i${n.s[0].length ? '' : ' msq-empty'}`}>{sub(0)}</span>
            <svg data-opidx={idx} className={`msq-r${ped}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path d="M2 62 L22 54 L46 96 L98 2" fill="none" stroke="currentColor" strokeWidth="1.3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
            <span data-opidx={idx} data-opzone="top" className={`msq-b${opEd ? ' mopedit-line' : ''}`}>{sub(1)}</span>
          </span>,
        );
        break;
      case 'idx':
        out.push(
          <span key={n.id} data-ni={idx} className={`midx${idx > 0 && nodes[idx - 1].t === 'sub' ? ' midx-low' : ''}${cls}`}>
            <span data-opidx={idx} className={`midx-b${opEd ? ' mopedit-bx' : ''}`} aria-hidden />
            {sub(0)}
          </span>,
        );
        break;
      case 'mat': {
        // zaznaczone komórki (prostokąt od komórki a do komórki z kursorem)
        const cc = cx.caret;
        let rect: ReturnType<typeof cellsBetween> | null = null;
        if (cc && cc.cells && !cc.res && cc.path.length >= path.length + 2 && pathEq(cc.path.slice(0, path.length), path) && cc.path[path.length] === idx)
          rect = cellsBetween(n.r, n.c, cc.cells.a, cc.path[path.length + 1]);
        out.push(
          <span key={n.id} data-ni={idx} data-opidx={idx} data-opzone="edges" className={`mmat${cls}${opEd ? ' mopedit-m' : ''}`} style={{ gridTemplateColumns: `repeat(${n.c}, auto)` }}>
            {n.s.map((_, si) => {
              const r = Math.floor(si / n.c);
              const k = si % n.c;
              const on = !!rect && r >= rect.r0 && r <= rect.r1 && k >= rect.c0 && k <= rect.c1;
              return (
                <span key={si} className={`mmc${on ? ' msel' : ''}`}>
                  {sub(si)}
                </span>
              );
            })}
          </span>,
        );
        break;
      }
      case 'prog': {
        // linie programu jedna pod drugą; z lewej podwójne kreski bloków (każdy poziom ma wcięcie), z prawej szare kreski
        // programu i instrukcji (od 2 linii) oraz szczeliny za nimi, w których też stoi kursor (na całej wysokości instrukcji)
        const cc = cx.caret;
        const here = !!cc && !cc.res && cc.path.length >= path.length + 2 && pathEq(cc.path.slice(0, path.length), path) && cc.path[path.length] === idx;
        const cur = here ? cc.path[path.length + 1] : -1;
        const direct = here && cc.path.length === path.length + 2;
        const nl = n.s.length;
        const bars = progBars(n);
        const per = n.s.map((_, si) => progBarsAt(n, si, bars));
        const dmax = Math.max(0, ...per.map((b) => b.length));
        const curB = cur >= 0 ? per[cur] : [];
        const lineKey = (si: number) => seqKey([...path, idx, si], cx.root);
        // początek i koniec bloku (linie o poziomie ≥ j) zawierającego wiersz r
        const blockA = (r: number, j: number) => {
          let a = r;
          while (a > 0 && n.lv[a - 1] >= j) a--;
          return a;
        };
        const blockB = (a: number) => {
          let b = a;
          while (b + 1 < nl && n.lv[b + 1] >= n.lv[a]) b++;
          return b;
        };
        const sel = direct && cc.blk === 2 ? { a: cur, b: blockB(cur), j: n.lv[cur] } : null;
        // kursor tuż przed lewą kreską bloku (na całej jego wysokości)
        const pre = direct && cc.blk === 1 ? { a: cur, b: blockB(cur), j: n.lv[cur] } : null;
        const lsel = direct && cc.lines ? progLineSpan(n, cc.lines.a, cur) : null;
        // prawa krawędź zaznaczenia: tuż za szarą kreską najbardziej zewnętrznej zaznaczonej instrukcji (kreska programu zostaje poza)
        let selSr = 0.75 * dmax + 0.4;
        if (lsel) {
          const dep = bars.map((b, k) => ({ b, k })).filter(({ b, k }) => k >= 1 && b.a >= lsel.lo && b.b <= lsel.hi).map(({ b, k }) => bars.slice(0, k).filter((x) => x.a <= b.a && x.b >= b.b).length);
          if (dep.length) selSr = Math.max(0, Math.min(...dep) * 0.75 - 0.15);
        }
        // wysoki kursor przed instrukcją wielolinijkową (na całej jej wysokości)
        let tall: { a: number; b: number } | null = null;
        if (direct && cc.i === 0 && !cc.op && cc.anchor === null && cc.lvl === undefined && !cc.blk && !cc.lines) {
          const st = bars.find((b, k) => k >= 1 && b.a === cur);
          let e = cur + 1;
          while (e < nl && n.lv[e] > n.lv[cur]) e++;
          const sp = st ?? { a: cur, b: e - 1 };
          if (sp.b > sp.a && n.s[cur][0]?.t === 'ch' && KW_OPEN.includes(n.s[cur][0].c)) tall = sp;
        }
        const slotBar = here && cc.lvl !== undefined ? curB[cc.lvl] : undefined;
        out.push(
          <span key={n.id} data-ni={idx} className={`mprog${cls}${here ? ' mprog-ed' : ''}`}>
            <span data-opidx={idx} data-opside={0} className={`mprog-bar${ped}`} />
            <span className="mprog-lines">
              {n.s.map((line, si) => {
                const d = n.lv[si];
                const mine = per[si];
                const nb = mine.length;
                const cells: React.ReactNode[] = [];
                for (let k = nb - 1; k >= 0; k--) {
                  cells.push(<span key={`b${k}`} className="mprgb" />);
                  if (k >= 1) {
                    const S = mine[k];
                    cells.push(<span key={`s${k}`} data-gut={k} data-gutseq={lineKey(S.b)} className={`mprs${slotBar === S ? ' mprs-on' : ''}`} />);
                  }
                }
                const inTall = !!tall && si >= tall.a && si <= tall.b;
                return (
                  <span key={si} className={`mprl${lsel && si >= lsel.lo && si <= lsel.hi ? ' mprl-sel' : ''}`} style={lsel && si >= lsel.lo && si <= lsel.hi ? ({ '--sl': `${Math.min(...n.lv.slice(lsel.lo, lsel.hi + 1)) * 1.1}em`, '--sr': `${selSr}em` } as React.CSSProperties) : undefined}>
                    {Array.from({ length: d }, (_, jj) => {
                      const j = jj + 1;
                      const a = blockA(si, j);
                      const on = !!sel && si >= sel.a && si <= sel.b && j === sel.j;
                      return <span key={j} data-blk={a} data-gutseq={lineKey(a)} className={`mprb${on ? ' mprb-sel' : ''}`} />;
                    })}
                    {inTall && <span className="mprcx" style={{ left: `${n.lv[tall!.a] * 1.1}em` }} />}
                    {pre && si >= pre.a && si <= pre.b && <span className="mprcx" style={{ left: `${(pre.j - 1) * 1.1}em` }} />}
                    {renderSeq(line, [...path, idx, si], tall && si === cur ? { ...cx, caret: null } : cx)}
                    <span className="mprg" contentEditable={false} style={{ width: `${0.75 * dmax}em` }}>
                      {cells}
                    </span>
                  </span>
                );
              })}
            </span>
          </span>,
        );
        break;
      }
      case 'sub':
        out.push(
          <span key={n.id} data-ni={idx} className={`msub${cls}`}>
            {sub(0)}
          </span>,
        );
        break;
      case 'paren':
      case 'det':
        out.push(
          <span key={n.id} data-ni={idx} className={`mparen${n.t === 'det' ? ' mdetn' : ''}${n.t === 'paren' && nodes[idx - 1] && (nodes[idx - 1].t === 'sub' || (nodes[idx - 1].t === 'ch' && /\p{L}/u.test((nodes[idx - 1] as Extract<MathNode, { t: 'ch' }>).c))) ? ' mcall' : ''}${cls}`}>
            <span data-opidx={idx} data-opside={0} className={`mpl${ped}`} />
            <span className="mpb">{sub(0)}</span>
            <span data-opidx={idx} data-opside={1} className={`mpr${ped}`} />
          </span>,
        );
        break;
    }
  });
  gap(nodes.length);
  if (out.includes(LINE_BREAK)) {
    // wzór złamany na kilka wierszy: pierwszy wiersz wyznacza linię bazową
    const lines: React.ReactNode[][] = [[]];
    let firstEnd = -1;
    out.forEach((o, k) => {
      if (o === LINE_BREAK) {
        if (firstEnd < 0) firstEnd = k;
        lines.push([]);
      } else lines[lines.length - 1].push(o);
    });
    // definicja w pierwszym wierszu: jej początek (przed treścią) jest mierzony, by wyrównać dalsze wiersze
    if (assignEnd > 0 && assignEnd <= firstEnd) lines[0] = [<span key="defpre" className="mdefpre">{lines[0].slice(0, assignEnd)}</span>, ...lines[0].slice(assignEnd)];
    return (
      <span key={key} data-seq={key} className="mseq mseq-ml">
        {lines.map((l, k) => (
          <span key={k} className="mline">
            {l}
          </span>
        ))}
      </span>
    );
  }
  return (
    <span key={key} data-seq={key} className="mseq">
      {out}
    </span>
  );
}

/** Edytowalna jednostka wyniku. */
export interface UnitView {
  nodes: MathNode[];
  kinds?: Map<string, IdKind>;
  caret: Caret | null;
}

/** Kursor w wyniku: komórka (0 dla liczby), pozycja między znakami i druga strona zaznaczenia. */
export interface RC {
  cell: number;
  pos: number;
  anchor?: { cell: number; pos: number } | null;
}

/** Jeden znak wyniku (wykładnik potęgi dziesięciu jest zapisany indeksem górnym). */
interface Glyph {
  t: string;
  sup?: boolean;
}
export interface ResCell {
  glyphs: Glyph[];
  /** własna jednostka komórki (macierz o różnych jednostkach) – element niepodzielny */
  unit?: MathNode[];
  /** macierz zagnieżdżona (element niepodzielny dla kursora) */
  nested?: ResMat;
}

const partGlyphs = (mant: string, exp: number | undefined, suffix = ''): Glyph[] => {
  const g: Glyph[] = [...mant, ...suffix].map((t) => ({ t }));
  if (exp !== undefined) {
    g.push({ t: '·' }, { t: '1' }, { t: '0' });
    for (const t of exp < 0 ? `−${-exp}` : String(exp)) g.push({ t, sup: true });
  }
  return g;
};

const numGlyphs = (num: NumView): Glyph[] => {
  if (!num.im) return partGlyphs(num.mant, num.exp);
  // liczba zespolona: „a + bi” (jednostka urojona zwykłym tekstem)
  const g: Glyph[] = [];
  if (num.paren) g.push({ t: '(' });
  if (!num.noRe) g.push(...partGlyphs(num.mant, num.exp), { t: ' ' }, { t: num.im.neg ? '−' : '+' }, { t: ' ' });
  else if (num.im.neg) g.push({ t: '−' });
  g.push(...partGlyphs(num.im.mant, num.im.exp, 'i'));
  if (num.paren) g.push({ t: ')' });
  return g;
};

/** Komórki wyniku (liczba = jedna komórka; macierz = komórki wierszami). */
export function resCells(res: ResultView): ResCell[] {
  if (res.mat) return res.mat.cells.map((c) => (c.nested ? { glyphs: [], nested: c.nested, unit: c.unitNodes } : { glyphs: numGlyphs(c.num), unit: c.unitNodes }));
  if (res.num) return [{ glyphs: numGlyphs(res.num) }];
  return [];
}
export const cellLen = (c: ResCell): number => (c.nested ? 1 : c.glyphs.length + (c.unit ? 1 : 0));
const matText = (m: ResMat): string => '[' + Array.from({ length: m.r }, (_, r) => m.cells.slice(r * m.c, (r + 1) * m.c).map((c) => (c.nested ? matText(c.nested) : cellText({ glyphs: numGlyphs(c.num), unit: c.unitNodes }))).join(' ')).join('; ') + ']';
/** Tekst komórki do schowka (liczba z wykładnikiem w zapisie „e”). */
export function cellText(c: ResCell): string {
  if (c.nested) return matText(c.nested) + (c.unit ? ' ' + nodesToText(c.unit) : '');
  let txt = '';
  let inExp = false;
  for (const g of c.glyphs) {
    if (g.sup && !inExp) {
      txt = txt.replace(/·10$/, 'e');
      inExp = true;
    }
    txt += g.t === '−' ? '-' : g.t;
  }
  return txt + (c.unit ? ' ' + nodesToText(c.unit) : '');
}

/** Zaznaczenie w wyniku: które znaki komórki `ci` są zaznaczone (zakres [lo,hi) albo wszystkie). */
function resSel(rc: RC | null | undefined, ci: number, rows: number, cols: number): 'all' | [number, number] | null {
  if (!rc || !rc.anchor) return null;
  if (rc.anchor.cell === rc.cell) {
    if (ci !== rc.cell || rc.anchor.pos === rc.pos) return null;
    return [Math.min(rc.anchor.pos, rc.pos), Math.max(rc.anchor.pos, rc.pos)];
  }
  const r = cellsBetween(rows, cols, rc.anchor.cell, rc.cell);
  const row = Math.floor(ci / cols);
  const col = ci % cols;
  return row >= r.r0 && row <= r.r1 && col >= r.c0 && col <= r.c1 ? 'all' : null;
}

/** Liczba wyniku: każdy znak osobno, żeby kursor i zaznaczenie mogły stać między znakami. */
/** Macierz zagnieżdżona w wyniku: tylko do odczytu, bez kursora w środku. */
const PlainMat: React.FC<{ m: ResMat; unit?: MathNode[]; id: string }> = ({ m, unit, id }) => (
  <span className="mnest">
    <span className="mmat mmat-res" style={{ gridTemplateColumns: `repeat(${m.c}, auto)` }}>
      {m.cells.map((c, i) => (
        <span key={i} className="mmc mval">
          {c.nested ? (
            <PlainMat m={c.nested} unit={c.unitNodes} id={`${id}.${i}`} />
          ) : (
            <>
              {numGlyphs(c.num).map((g, k) => (
                <span key={k} className={`rg${g.sup ? ' rg-sup' : ''}`}>
                  {g.t}
                </span>
              ))}
              {c.unitNodes && (
                <span className="munit munit-cell">{renderSeq(c.unitNodes, [], { kinds: undefined, caret: null, root: `${id}.${i}`, unit: true })}</span>
              )}
            </>
          )}
        </span>
      ))}
    </span>
    {unit && <span className="munit munit-cell">{renderSeq(unit, [], { kinds: undefined, caret: null, root: `${id}u`, unit: true })}</span>}
  </span>
);

const CellView: React.FC<{ cell: ResCell; ci: number; rc?: RC | null; rows: number; cols: number }> = ({ cell, ci, rc, rows, cols }) => {
  const sel = resSel(rc, ci, rows, cols);
  const here = !!rc && rc.cell === ci;
  const out: React.ReactNode[] = [];
  const on = (k: number): boolean => sel === 'all' || (!!sel && k >= sel[0] && k < sel[1]);
  if (cell.nested) {
    if (here && rc!.pos === 0) out.push(caretEl);
    out.push(
      <span key="n" data-rp={0} className={`rg rg-n${on(0) ? ' msel' : ''}`}>
        <PlainMat m={cell.nested} unit={cell.unit} id={`n${ci}`} />
      </span>,
    );
    if (here && rc!.pos === 1) out.push(caretEl);
    return <span data-rcell={ci}>{out}</span>;
  }
  cell.glyphs.forEach((g, k) => {
    if (here && rc!.pos === k) out.push(caretEl);
    out.push(
      <span key={k} data-rp={k} className={`rg${g.sup ? ' rg-sup' : ''}${on(k) ? ' msel' : ''}`}>
        {g.t}
      </span>,
    );
  });
  const L = cell.glyphs.length;
  if (cell.unit) {
    if (here && rc!.pos === L) out.push(caretEl);
    out.push(
      <span key="u" data-rp={L} className={`munit munit-cell rg-u${on(L) ? ' msel' : ''}`}>
        {renderSeq(cell.unit, [], { kinds: undefined, caret: null, root: `m${ci}`, unit: true })}
      </span>,
    );
  }
  if (here && rc!.pos === cellLen(cell)) out.push(caretEl);
  return <span data-rcell={ci}>{out}</span>;
};

/** Wynik obliczeń pokazany za wzorem: „= liczba jednostka” albo „= macierz jednostka”. Komunikat błędu pokazuje pole pod sobą. */
export const ResultView_: React.FC<{ res: ResultView; caret: boolean; unit?: UnitView; rc?: RC | null }> = ({ res, caret, unit, rc }) => {
  const cells = resCells(res);
  const rows = res.mat ? res.mat.r : 1;
  const cols = res.mat ? res.mat.c : 1;
  return (
    <span className="mres" data-res>
      <span className="mc mop mq" style={{ padding: '0 0.22em' }}>
        =
      </span>
      {res.num && (
        <span className="mval">
          <CellView cell={cells[0]} ci={0} rc={rc} rows={1} cols={1} />
        </span>
      )}
      {res.mat && (
        <span className="mmat mmat-res" style={{ gridTemplateColumns: `repeat(${res.mat.c}, auto)` }}>
          {cells.map((cell, i) => (
            <span key={i} className="mmc mval">
              <CellView cell={cell} ci={i} rc={rc} rows={rows} cols={cols} />
            </span>
          ))}
        </span>
      )}
      {unit && (
        <span className="munit" data-unit>
          {renderSeq(unit.nodes, [], { kinds: unit.kinds, caret: unit.caret, root: 'u', unit: true })}
        </span>
      )}
      {caret && caretEl}
    </span>
  );
};

interface Props {
  body: MathNode[];
  kinds?: Map<string, IdKind>;
  /** kursor – tylko dla pola, które jest właśnie edytowane */
  caret: Caret | null;
  /** wynik do pokazania (gdy „=” wciśnięte) */
  result?: ResultView;
  /** jednostka wyniku (jej zapis i kursor, gdy jest edytowana) */
  unit?: UnitView;
  /** kursor / zaznaczenie w wyniku */
  rc?: RC | null;
  /** obiekty z błędem obliczeń (zawsze czerwone) */
  errIds?: Set<string>;
  /** komunikat błędu – tylko w trakcie edycji pola, pod nim */
  errMsg?: string;
}

/** Wzór w zapisie naturalnym wraz z wynikiem. */
export const MathBody: React.FC<Props> = ({ body, kinds, caret, result, unit, rc, errIds, errMsg }) => (
  <span className="mcontent" data-content>
    <span className="mbase" />
    {renderSeq(body, [], { kinds, caret, root: 'r', errIds })}
    {result && <ResultView_ res={result} caret={!!caret?.res} unit={unit} rc={rc} />}
    {errMsg && <span className="merr-msg">{errMsg}</span>}
  </span>
);

/**
 * Układ pionowy, którego nie da się wyrazić samym CSS (wywoływane po każdym renderze, od najgłębszych elementów):
 *  – kreska ułamka leży na osi tekstu, niezależnie od tego, jak wysoki jest licznik i mianownik (także w ułamkach piętrowych),
 *  – wykładnik przy wysokiej podstawie (nawias, ułamek, pierwiastek) jest wyrównany do jej górnej krawędzi.
 */
export function alignMath(root: HTMLElement, zoom: number): void {
  const z = zoom || 1;
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  const baselineOf = (el: HTMLElement): number => {
    el.parentElement!.insertBefore(probe, el);
    const y = probe.getBoundingClientRect().bottom;
    probe.remove();
    return y;
  };
  // złamany wzór z definicją: dalsze wiersze zaczynają się pod treścią za „:=”
  root.querySelectorAll<HTMLElement>('.mseq-ml').forEach((m) => {
    const pre = m.querySelector<HTMLElement>(':scope > .mline > .mdefpre');
    const lines = Array.from(m.querySelectorAll<HTMLElement>(':scope > .mline')).slice(1);
    lines.forEach((l) => (l.style.marginLeft = ''));
    if (!pre) return;
    const w = pre.getBoundingClientRect().width / z;
    lines.forEach((l) => (l.style.marginLeft = `${w.toFixed(2)}px`));
  });
  const fr = Array.from(root.querySelectorAll<HTMLElement>('.mfrac')).reverse();
  for (const f of fr) {
    const bar = f.querySelector<HTMLElement>(':scope > .mfbar');
    if (!bar) continue;
    f.style.verticalAlign = '';
    const base = baselineOf(f);
    const r = bar.getBoundingClientRect();
    const barMid = (r.top + r.bottom) / 2;
    const axis = 0.27 * parseFloat(getComputedStyle(f).fontSize);
    const raise = (base - barMid) / z - axis; // dodatnie: ułamek leży za nisko
    f.style.verticalAlign = `${(-raise).toFixed(2)}px`;
  }
  // wykładniki: od końca, żeby zagnieżdżone były już ustawione
  const sw = Array.from(root.querySelectorAll<HTMLElement>('.msup-w')).reverse();
  for (const w of sw) {
    const sup = w.querySelector<HTMLElement>(':scope > .msup');
    let prev = w.previousElementSibling as HTMLElement | null;
    while (prev && !prev.hasAttribute('data-ni')) prev = prev.previousElementSibling as HTMLElement | null; // pomijamy kursor i puste miejsca
    if (!sup) continue;
    sup.style.removeProperty('--lift');
    if (!prev) continue;
    const lift = (sup.getBoundingClientRect().top - prev.getBoundingClientRect().top) / z;
    if (lift > 0.5) sup.style.setProperty('--lift', `${lift.toFixed(2)}px`);
  }
}
