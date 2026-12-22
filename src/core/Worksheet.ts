/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Model dokumentu: arkusz obliczeniowy. To jest „silnik” jednej zakładki: dane arkusza, historia cofania i format pliku.
 * Interfejs (App, SheetView, paski) zna tylko tę klasę, więc docelowy silnik obliczeń i regiony (wyrażenia, tekst, wykresy)
 * dodaje się tutaj, a nie w komponentach.
 */

export const FILE_EXT = 'zws';
export const FILE_FILTERS = [{ name: `Arkusz Zero (*.${FILE_EXT})`, extensions: [FILE_EXT] }];
const FORMAT = 'zero-worksheet';
const VERSION = 2;

/** Opcje całego arkusza (pasek opcji). */
export type Notation = 'general' | 'decimal' | 'scientific' | 'engineering' | 'percent';
export const NOTATION_LIST: Notation[] = ['general', 'decimal', 'scientific', 'engineering', 'percent'];

export interface SheetOptions {
  /** sposób zapisu liczb w wynikach */
  notation: Notation;
  /** pokazuj końcowe zera */
  zeros: boolean;
  /** liczba miejsc dziesiętnych w wynikach */
  precision: number;
  /** rozmiar czcionki regionów (px) */
  fontSize: number;
}

/**
 * Węzeł wzoru. Wzór to ciąg węzłów: pojedynczy znak (`ch`: cyfra, litera, + - * albo „:=”) albo struktura
 * z własnymi ciągami potomnymi (`s`): ułamek (licznik, mianownik), pierwiastek, nawias i wykładnik potęgi.
 * Wykładnik (`sup`) dotyczy węzła stojącego bezpośrednio przed nim (np. liczby, nazwy, nawiasu).
 */
export type MathNode =
  | { id: string; t: 'ch'; c: string }
  | { id: string; t: 'frac' | 'sqrt' | 'paren' | 'sup' | 'sub' | 'idx' | 'det'; s: MathNode[][] }
  /** macierz r×c; komórki (`s`) leżą wierszami */
  | { id: string; t: 'mat'; r: number; c: number; s: MathNode[][] }
  /** program (Mathcad: Programming): linie `s`, poziom wcięcia każdej linii w `lv` (ta sama długość co `s`) */
  | { id: string; t: 'prog'; s: MathNode[][]; lv: number[] };
export type StructKind = 'frac' | 'sqrt' | 'paren' | 'sup' | 'sub' | 'idx' | 'det';
/** Największy rozmiar macierzy (wiersze lub kolumny). */
export const MAT_MAX = 40;
/** Liczba ciągów potomnych każdej struktury. */
export const STRUCT_SEQS: Record<StructKind, number> = { frac: 2, sqrt: 2, paren: 1, sup: 1, sub: 1, idx: 1, det: 1 };

/**
 * Program (blok linii, Mathcad: Programming). Linia to ciąg węzłów; słowo kluczowe (`if`, `while`…) stoi na jej początku
 * jako znak `ch` (jest działaniem: da się je zaznaczyć, zamienić i skasować), a poziom wcięcia leży w `lv` programu.
 * Linia z otwierającym słowem (`if`, `else`, `while`, `for`, `try`…) ma blok: kolejne linie o większym poziomie.
 */
export const PROG_KW = ['if', 'elseif', 'alsoif', 'else', 'while', 'for', 'break', 'continue', 'return', 'try', 'onerror'] as const;
export type ProgKw = (typeof PROG_KW)[number];
export const isKw = (c: string): c is ProgKw => (PROG_KW as readonly string[]).includes(c);
/** słowa z blokiem linii pod sobą */
export const KW_OPEN: readonly string[] = ['if', 'elseif', 'alsoif', 'else', 'while', 'for', 'try', 'onerror'];
/** słowa, po których stoi wyrażenie (warunek, zakres, wartość) */
export const KW_EXPR: readonly string[] = ['if', 'elseif', 'alsoif', 'while', 'for', 'return'];
/** lokalne przypisanie a ← b oraz „należy do” w pętli for x ∈ zakres */
export const LARROW = '←';
export const IN_OP = '∈';
export const isProgCh = (c: string): boolean => isKw(c) || c === LARROW || c === IN_OP;
export const PROG_MAX_LINES = 300;
export const PROG_MAX_LEVEL = 12;
/** Napis słowa kluczowego na ekranie. */
export const KW_TEXT: Record<ProgKw, string> = { if: 'if', elseif: 'else if', alsoif: 'also if', else: 'else', while: 'while', for: 'for', break: 'break', continue: 'continue', return: 'return', try: 'try', onerror: 'on error' };

/** Złamanie wiersza (Equation Break): znak działania, po którym wzór przechodzi do nowego wiersza: „↲+”, „↲-”, „↲*”, „↲/”. */
export const BRK = '\u21b2';
export const isBrk = (c: string): boolean => c.length === 2 && c[0] === BRK && '+-*/'.includes(c[1]);
/** Działanie ukryte w złamaniu wiersza (albo sam znak, gdy to zwykły znak). */
export const brkOp = (c: string): string => (isBrk(c) ? c[1] : c);

/**
 * Operatory porównania i logiczne (Mathcad: Operators › Comparison). Wynik to 1 (prawda) albo 0 (fałsz).
 * `==` to logiczne „równe” (gruby znak =, Ctrl+=); zwykłe `=` pokazuje wynik.
 */
export const EQ = '==';
export const NOT = '¬';
export const CMP_OPS = ['<', '>', '≤', '≥', EQ, '≠'] as const;
export type CmpOp = (typeof CMP_OPS)[number];
export const LOGIC_OPS = ['∧', '∨'] as const;
export type LogicOp = (typeof LOGIC_OPS)[number];
export const isCmp = (c: string): c is CmpOp => (CMP_OPS as readonly string[]).includes(c);
export const isLogic = (c: string): c is LogicOp => (LOGIC_OPS as readonly string[]).includes(c);

let idCounter = 0;
/** Nowy identyfikator węzła lub regionu (unikalny w sesji). */
export const newId = (prefix = 'n'): string => `${prefix}${(++idCounter).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Region arkusza: pole matematyczne (wzór) albo pole tekstowe. */
export interface Region {
  id: string;
  kind: 'math' | 'text';
  /** położenie punktu wstawienia na arkuszu (px, wielokrotność siatki) */
  x: number;
  y: number;
  /** wzór (pole matematyczne) */
  body: MathNode[];
  /** treść (pole tekstowe) */
  text: string;
  /** czy za wzorem pokazać wynik („=” wciśnięte) */
  result: boolean;
  /** jednostka wyniku wpisana przez użytkownika (null = dobierana automatycznie) */
  unit: MathNode[] | null;
  /** rozmiar czcionki tego pola (null = domyślny arkusza) */
  fontSize: number | null;
  /** liczba miejsc dziesiętnych wyniku tego pola (null = domyślna arkusza) */
  precision: number | null;
  /** sposób zapisu liczb tego pola (null = domyślny arkusza) */
  notation: Notation | null;
  /** końcowe zera w tym polu (null = domyślnie jak w arkuszu) */
  zeros: boolean | null;
}

/** Marginesy strony (mm). */
export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SheetData {
  format: typeof FORMAT;
  version: number;
  /** wymiary strony arkusza w pikselach */
  page: { width: number; height: number };
  /** marginesy strony (mm); dolny jest tylko górną granicą – obszar pisania ma pełną liczbę oczek siatki */
  margins: Margins;
  /** rozmiar oczka siatki (mm): 5 (zwykła) albo 2,5 (gęsta) */
  gridMm: number;
  options: SheetOptions;
  regions: Region[];
}

export const PAGE_LIMITS = { minW: 400, maxW: 4000, minH: 400, maxH: 20000 };

export const defaultData = (): SheetData => ({
  format: FORMAT,
  version: VERSION,
  page: { width: 794, height: 1123 },
  margins: { top: 25, right: 25, bottom: 25, left: 25 },
  gridMm: 5,
  options: { precision: 3, fontSize: 18, notation: 'general', zeros: false },
  regions: [],
});

const clamp = (v: unknown, lo: number, hi: number, def: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  return Math.min(hi, Math.max(lo, n));
};

// ------------------------------------------------------------------------------------------------
// Geometria arkusza: strona, marginesy, siatka
// ------------------------------------------------------------------------------------------------

/** Piksele (96 dpi) na milimetr. */
export const MM = 96 / 25.4;
/** Zwykła i gęsta siatka (mm). Wiersz (Enter) ma zawsze 5 mm. */
export const GRID_NORMAL_MM = 5;
export const GRID_DENSE_MM = 2.5;
export const ROW_MM = 5;
/** Dodatkowy obszar „na marginesie” w widoku szkicu (mm) – zamiast prawego marginesu. */
export const EXTRA_MM = 190;
/** Odstęp między kartkami w widoku strony (px). */
export const PAGE_GAP = 28;
/** Najmniejszy obszar pisania (mm) – marginesy nie mogą go zjeść. */
export const MIN_WRITE_MM = 50;
export const MARGIN_MAX_MM = 100;
/** Gotowe zestawy marginesów (wszystkie cztery strony). */
export const MARGIN_PRESETS: number[] = [25, 12.5, 50, 30.48];

export type SheetViewMode = 'page' | 'draft';

/** Układ arkusza: jak współrzędne pól (od lewego górnego rogu obszaru pisania, strony jedna pod drugą) układają się na ekranie. */
export interface Geo {
  view: SheetViewMode;
  /** oczko siatki i wiersz (px) */
  G: number;
  ROW: number;
  /** obszar pisania jednej strony (px): szerokość i wysokość (pełna liczba oczek) */
  wW: number;
  wH: number;
  /** marginesy lewy i górny (px) */
  ml: number;
  mt: number;
  pageW: number;
  pageH: number;
  /** największe x pola: szerokość obszaru pisania (widok szkicu: wraz z dodatkowym obszarem) */
  xMax: number;
  pages: number;
  /** wysokość wszystkich obszarów pisania razem (współrzędna y poza nią nie istnieje) */
  yMax: number;
  /** rozmiar całego arkusza na ekranie (px) */
  totalW: number;
  totalH: number;
  /** odstęp początków kolejnych kartek w widoku strony */
  pitch: number;
  /** współrzędne pola → współrzędne na ekranie arkusza */
  map: (x: number, y: number) => { X: number; Y: number };
  /** odwrotnie; `clamp` ogranicza punkt do obszaru pisania (kliknięcie w marginesie albo w przerwie między kartkami) */
  inv: (X: number, Y: number, clamp?: boolean) => { x: number; y: number };
}

/** Liczba mm → px; marginesy są dowolne, ale obszar pisania ma co najmniej MIN_WRITE_MM. */
export function writingArea(d: SheetData): { ml: number; mt: number; wW: number; wH: number; G: number } {
  const G = d.gridMm * MM;
  const ml = d.margins.left * MM;
  const mt = d.margins.top * MM;
  const wW = Math.max(MIN_WRITE_MM * MM, d.page.width - ml - d.margins.right * MM);
  const hAvail = Math.max(MIN_WRITE_MM * MM, d.page.height - mt - d.margins.bottom * MM);
  // dolny margines dopasowuje się tak, by w pionie mieściła się pełna liczba oczek siatki (nie więcej niż ustawiony margines)
  const wH = Math.max(G, Math.floor(hAvail / G + 1e-9) * G);
  return { ml, mt, wW, wH, G };
}

/** Faktyczny dolny margines (mm) po dopasowaniu do siatki. */
export const effectiveBottomMm = (d: SheetData): number => (d.page.height - d.margins.top * MM - writingArea(d).wH) / MM;

export function geometry(d: SheetData, view: SheetViewMode, plusY?: number | null, minPages = 1): Geo {
  const { ml, mt, wW, wH, G } = writingArea(d);
  const pages = Math.max(minPages, sheetPages(d, plusY));
  const pageW = d.page.width;
  const pageH = d.page.height;
  const pitch = pageH + PAGE_GAP;
  const extra = EXTRA_MM * MM;
  const yMax = pages * wH;
  if (view === 'draft') {
    return {
      view, G, ROW: ROW_MM * MM, wW, wH, ml, mt, pageW, pageH, pages, yMax, pitch: wH,
      xMax: wW + extra,
      totalW: wW + extra,
      totalH: yMax,
      map: (x, y) => ({ X: x, Y: y }),
      inv: (X, Y) => ({ x: X, y: Y }),
    };
  }
  return {
    view, G, ROW: ROW_MM * MM, wW, wH, ml, mt, pageW, pageH, pages, yMax, pitch,
    xMax: wW,
    totalW: pageW,
    totalH: pages * pageH + (pages - 1) * PAGE_GAP,
    map: (x, y) => {
      const p = Math.min(pages - 1, Math.max(0, Math.floor(y / wH + 1e-9)));
      return { X: ml + x, Y: p * pitch + mt + (y - p * wH) };
    },
    inv: (X, Y, clamp = false) => {
      const p = Math.min(pages - 1, Math.max(0, Math.floor(Y / pitch)));
      let local = Y - p * pitch - mt;
      let x = X - ml;
      if (clamp) {
        local = Math.min(wH - G, Math.max(0, local));
        x = Math.min(wW, Math.max(0, x));
      }
      return { x, y: p * wH + local };
    },
  };
}

/**
 * Liczba stron arkusza: wynika z położenia pól i plusika (nic nie jest zapisywane). Strona istnieje, dopóki leży na niej
 * jakieś pole albo plusik, albo leży pod nią kolejna zajęta strona; Enter na dole ostatniej strony dokłada nową.
 */
export function sheetPages(d: SheetData, plusY?: number | null): number {
  const { wH, G } = writingArea(d);
  let need = plusY == null ? 0 : plusY + G;
  for (const r of d.regions) need = Math.max(need, r.y + G);
  return Math.max(1, Math.ceil(need / wH - 1e-9));
}

/** Znak-wypełniacz: puste miejsce na wartość, gdy wpisano działanie bez operandu. */
export const PH = '\u25a1';

/** Marginesy nie mogą zostawić obszaru pisania mniejszego niż MIN_WRITE_MM (zmniejsza się prawy i dolny, potem lewy i górny). */
export function fitMargins(d: SheetData): void {
  const wmm = d.page.width / MM;
  const hmm = d.page.height / MM;
  const m = d.margins;
  const fit = (a: 'left' | 'top', b: 'right' | 'bottom', total: number) => {
    const over = m[a] + m[b] - (total - MIN_WRITE_MM);
    if (over <= 0) return;
    const cutB = Math.min(m[b], over);
    m[b] -= cutB;
    m[a] = Math.max(0, m[a] - (over - cutB));
  };
  fit('left', 'right', wmm);
  fit('top', 'bottom', hmm);
}

function sanitizeNodes(raw: unknown, depth = 0): MathNode[] {
  if (!Array.isArray(raw) || depth > 40) return [];
  const out: MathNode[] = [];
  for (const n of raw) {
    if (!n || typeof n !== 'object') continue;
    if (n.t === 'ch' && typeof n.c === 'string' && n.c.length > 0 && (n.c.length <= 2 || isKw(n.c)) && n.c !== PH) out.push({ id: newId(), t: 'ch', c: n.c });
    else if (n.t === 'prog' && Array.isArray(n.s)) {
      const cnt = Math.min(PROG_MAX_LINES, Math.max(1, n.s.length));
      const s: MathNode[][] = [];
      const lv: number[] = [];
      for (let i = 0; i < cnt; i++) {
        s.push(sanitizeNodes(n.s[i], depth + 1));
        lv.push(Math.min(PROG_MAX_LEVEL, Math.max(0, Math.round(Number(n.lv?.[i])) || 0)));
      }
      lv[0] = 0;
      out.push({ id: newId(), t: 'prog', s, lv });
    }
    else if (n.t === 'mat' && Array.isArray(n.s)) {
      const r = Math.min(MAT_MAX, Math.max(1, Math.round(Number(n.r)) || 1));
      const c = Math.min(MAT_MAX, Math.max(1, Math.round(Number(n.c)) || 1));
      const s: MathNode[][] = [];
      for (let i = 0; i < r * c; i++) s.push(sanitizeNodes(n.s[i], depth + 1));
      out.push({ id: newId(), t: 'mat', r, c, s });
    } else if ((n.t === 'frac' || n.t === 'sqrt' || n.t === 'paren' || n.t === 'sup' || n.t === 'sub' || n.t === 'idx' || n.t === 'det') && Array.isArray(n.s)) {
      const k = n.t as StructKind;
      const s: MathNode[][] = [];
      // starszy zapis pierwiastka miał tylko liczbę podpierwiastkową: [stopień, liczba podpierwiastkowa]
      const src: unknown[] = k === 'sqrt' && n.s.length === 1 ? [[], n.s[0]] : n.s;
      for (let i = 0; i < STRUCT_SEQS[k]; i++) s.push(sanitizeNodes(src[i], depth + 1));
      out.push({ id: newId(), t: k, s });
    }
  }
  return out;
}

/** Scala wczytane dane z domyślnymi; zwraca null, gdy to nie jest plik arkusza. */
export function sanitize(raw: unknown): SheetData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<SheetData>;
  if (r.format !== FORMAT) return null;
  const d = defaultData();
  d.page.width = clamp(r.page?.width, PAGE_LIMITS.minW, PAGE_LIMITS.maxW, d.page.width);
  d.page.height = clamp(r.page?.height, PAGE_LIMITS.minH, PAGE_LIMITS.maxH, d.page.height);
  const legacy = !r.version || r.version < 2;
  d.gridMm = r.gridMm === GRID_DENSE_MM ? GRID_DENSE_MM : GRID_NORMAL_MM;
  if (legacy) d.margins = { top: 0, right: 0, bottom: 0, left: 0 };
  else {
    const m = (r.margins ?? {}) as Partial<Margins>;
    d.margins = {
      top: clamp(m.top, 0, MARGIN_MAX_MM, 25),
      right: clamp(m.right, 0, MARGIN_MAX_MM, 25),
      bottom: clamp(m.bottom, 0, MARGIN_MAX_MM, 25),
      left: clamp(m.left, 0, MARGIN_MAX_MM, 25),
    };
    fitMargins(d);
  }
  d.options.precision = Math.round(clamp(r.options?.precision, 0, 15, d.options.precision));
  d.options.fontSize = Math.round(clamp(r.options?.fontSize, 8, 48, d.options.fontSize));
  // starsze pliki: zapis dziesiętny, jak dotąd
  d.options.notation = NOTATION_LIST.includes(r.options?.notation as Notation) ? (r.options!.notation as Notation) : 'decimal';
  d.options.zeros = r.options?.zeros === true;
  if (Array.isArray(r.regions)) {
    const seen = new Set<string>();
    for (const x of r.regions as Partial<Region>[]) {
      if (!x || (x.kind !== 'math' && x.kind !== 'text')) continue;
      let id = typeof x.id === 'string' && x.id ? x.id : newId('r');
      if (seen.has(id)) id = newId('r');
      seen.add(id);
      // pliki sprzed siatki w mm: położenia liczono w oczkach po 20 px – zostają te same oczka nowej siatki
      const px = clamp(x.x, 0, 1e5, 0);
      const py = clamp(x.y, 0, 1e5, 0);
      const G0 = GRID_NORMAL_MM * MM;
      d.regions.push({
        id,
        kind: x.kind,
        x: legacy ? Math.round(px / 20) * G0 : px,
        y: legacy ? Math.round(py / 20) * G0 : py,
        body: x.kind === 'math' ? sanitizeNodes(x.body) : [],
        text: x.kind === 'text' && typeof x.text === 'string' ? x.text : '',
        result: x.kind === 'math' && !!x.result,
        unit: x.kind === 'math' && Array.isArray(x.unit) && x.unit.length ? sanitizeNodes(x.unit) : null,
        fontSize: typeof x.fontSize === 'number' ? Math.round(clamp(x.fontSize, 8, 48, 18)) : null,
        precision: x.kind === 'math' && typeof x.precision === 'number' ? Math.round(clamp(x.precision, 0, 15, 3)) : null,
        notation: x.kind === 'math' && NOTATION_LIST.includes(x.notation as Notation) ? (x.notation as Notation) : null,
        zeros: x.kind === 'math' && typeof x.zeros === 'boolean' ? x.zeros : null,
      });
    }
  }
  return d;
}

interface HistoryEntry {
  /** unikalny numer stanu: dokument jest „niezmieniony”, gdy numer bieżącego stanu równa się zapisanemu */
  id: number;
  json: string;
  label: string;
  /** klucz scalania: kolejne zmiany z tym samym kluczem (pisanie) tworzą jeden krok historii */
  coalesce?: string;
  time: number;
}

export class Worksheet {
  title: string;
  data: SheetData;
  private history: HistoryEntry[];
  private cur = 0;
  private nextId = 1;

  constructor(title: string, data: SheetData = defaultData()) {
    this.title = title;
    this.data = data;
    this.history = [{ id: 0, json: JSON.stringify(data), label: 'Początek', time: 0 }];
  }

  /** Numer bieżącego stanu historii (do wykrywania niezapisanych zmian). */
  mark(): number {
    return this.history[this.cur].id;
  }

  /**
   * Zmienia dane jednym krokiem historii. Nic nie robi, gdy zmiana niczego nie zmieniła.
   * Z `coalesce` zmiany o tym samym kluczu, następujące tuż po sobie, scalają się w jeden krok (cofnięcie całego wpisanego fragmentu).
   */
  commit(label: string, mutate: (d: SheetData) => void, coalesce?: string): boolean {
    const next: SheetData = JSON.parse(JSON.stringify(this.data));
    mutate(next);
    const json = JSON.stringify(next);
    if (json === this.history[this.cur].json) return false;
    const now = Date.now();
    const last = this.history[this.cur];
    const atTop = this.cur === this.history.length - 1;
    this.history.length = this.cur + 1;
    if (coalesce && atTop && last.coalesce === coalesce && now - last.time < 1500 && this.cur > 0) {
      this.history[this.cur] = { id: this.nextId++, json, label, coalesce, time: now };
    } else {
      this.history.push({ id: this.nextId++, json, label, coalesce, time: now });
      this.cur++;
    }
    this.data = next;
    return true;
  }

  /** Liczba kroków do cofnięcia i do ponowienia. */
  historySteps(): { undo: number; redo: number } {
    return { undo: this.cur, redo: this.history.length - 1 - this.cur };
  }

  canUndo(): boolean {
    return this.cur > 0;
  }
  canRedo(): boolean {
    return this.cur < this.history.length - 1;
  }
  undo(): boolean {
    return this.canUndo() && this.goTo(this.cur - 1);
  }
  redo(): boolean {
    return this.canRedo() && this.goTo(this.cur + 1);
  }
  private goTo(i: number): boolean {
    this.cur = i;
    this.data = JSON.parse(this.history[i].json);
    return true;
  }

  /** Czyści historię (np. po wczytaniu pliku): bieżący stan staje się jedynym. */
  clearHistory(): void {
    const e = this.history[this.cur];
    this.history = [{ ...e, label: 'Początek', coalesce: undefined }];
    this.cur = 0;
  }

  serialize(): string {
    return JSON.stringify(this.data, null, 2);
  }

  /** Wczytuje arkusz z tekstu pliku; null, gdy plik jest uszkodzony albo nie jest arkuszem. */
  static parse(title: string, text: string): Worksheet | null {
    try {
      const d = sanitize(JSON.parse(text));
      return d ? new Worksheet(title, d) : null;
    } catch {
      return null;
    }
  }
}
