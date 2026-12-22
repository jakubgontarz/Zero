/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { geometry, newId, MM } from '../core/Worksheet.ts';
import type { Geo, SheetViewMode } from '../core/Worksheet.ts';
import type { MathNode, Region, SheetData, Worksheet } from '../core/Worksheet.ts';
import { evalSheet } from '../core/MathEval.ts';
import type { RegionEval, ResultView } from '../core/MathEval.ts';
import * as ME from '../core/MathEdit.ts';
import type { Caret, Ed, Pos } from '../core/MathEdit.ts';
import { MathBody, alignMath, resCells, cellLen, cellText } from './MathView.tsx';
import type { RC } from './MathView.tsx';
import type { UnitView } from './MathView.tsx';
import { CURSOR_POS_ID, ZOOM_MAX, ZOOM_MIN } from './StatusBar.tsx';

/** Odstęp strony od krawędzi obszaru roboczego (px ekranu). */
export const SHEET_PAD = 32;

export interface SheetScroll {
  left: number;
  top: number;
}

/** Polecenia dla paska narzędzi i wydruku. */
export interface SheetHandle {
  /** wpisuje znak/działanie tak, jakby wpisano je z klawiatury (do aktywnego pola albo w miejscu plusika) */
  typeKey: (key: string) => void;
  /** zakłada pole tekstowe w miejscu plusika */
  newText: () => void;
  newMath: () => void;
  /** oddaje fokus klawiatury arkuszowi (np. po wpisaniu wartości w pasku opcji) */
  focus: () => void;
  /** zawartość strony do wydruku (HTML) */
  printHtml: () => string | null;
  /** liczba kartek w widoku strony (z częściami pól przechodzącymi na następną stronę) */
  pageCount: () => number;
  /** Edycja > Kopiuj / Wytnij / Wklej (pola, wzory i wyniki) */
  clip: (kind: 'copy' | 'cut' | 'paste') => void;
}

interface Props {
  sheet: Worksheet;
  /** Wywoływane po każdej zmianie danych arkusza */
  onChange: () => void;
  /** Zmienia się po cofnięciu/ponowieniu: kończy edycję i czyści zaznaczenie */
  epoch: number;
  zoom: number;
  /** widok strony (kartki z marginesami) albo szkicu (jedna ciągła płachta z dodatkowym obszarem z prawej) */
  view: SheetViewMode;
  gridVisible: boolean;
  /** Położenie przewijania zapamiętane dla tej zakładki (stosowane przy pierwszym wyświetleniu) */
  initialScroll: SheetScroll;
  onScroll: (s: SheetScroll) => void;
  onZoom: (z: number) => void;
  /** Szerokość widocznego obszaru (do „Dopasuj szerokość”) */
  onViewWidth: (w: number) => void;
  /** Krok powiększenia kółkiem z Ctrl (%) */
  wheelZoomStep: number;
  /** Identyfikator edytowanego pola (null, gdy nic nie jest edytowane): do ustawień czcionki i dokładności pola */
  onEditChange?: (id: string | null) => void;
  /** zmiana zaznaczenia pól (do ustawień formatu dla zaznaczonych pól) */
  onSelectChange?: (ids: string[]) => void;
}

interface EditState {
  id: string;
  /** edytowany zapis: wzór albo jednostka wyniku */
  target: 'body' | 'unit';
  caret: Caret;
  /** kursor / zaznaczenie w wyniku (tylko przy target „body”); wtedy kursor wzoru jest ukryty */
  rc?: RC | null;
}

interface HitPos extends Pos {
  res?: boolean;
  root?: string;
  /** kliknięto symbol działania / nawias / kreskę (edycja symbolu): `i` to numer węzła, `side` – strona nawiasu */
  op?: boolean;
  side?: 0 | 1;
  /** kliknięto szarą kreskę poziomu po prawej stronie linii programu: nowy poziom tej linii */
  lvl?: number;
  /** kliknięto lewą kreskę bloku programu */
  blk?: 1 | 2;
  gut?: boolean;
  /** punkt w znakach wyniku */
  rc?: { cell: number; pos: number };
}

/** Wewnętrzny schowek: pozwala wkleić dokładnie skopiowaną strukturę (ułamki, pierwiastki). */
let internalClip: { text: string; nodes: MathNode[] } | null = null;
/** skopiowane całe pola (z położeniem względnym) – do wklejania na arkusz */
let internalRegions: { text: string; regions: Region[]; w: number } | null = null;
const REGION_MIME = 'application/x-zero-regions';

/**
 * Widok strony: pole sięgające poza dolną krawędź obszaru pisania jest tam ucinane (nie wchodzi w dolny margines),
 * a jego dalsza część pojawia się (jako nieklikalna kopia) od górnego marginesu następnej strony.
 * `heightOf` – wysokość pola (px), `pageOf` – strona, na której leży pole; kopie powstają w `root` (może to być klon do druku).
 */
function splitAcrossPages(root: HTMLElement, geo: Geo, heightOf: (el: HTMLElement) => number, pageOf: (rid: string) => number): number {
  let need = 1;
  root.querySelectorAll('.mcont').forEach((n) => n.remove());
  if (geo.view !== 'page') {
    root.querySelectorAll<HTMLElement>('[data-rid]').forEach((el) => (el.style.clipPath = ''));
    return 1;
  }
  root.querySelectorAll<HTMLElement>('[data-rid]').forEach((el) => {
    el.style.clipPath = '';
    if (el.style.display === 'none' || el.classList.contains('editing')) return;
    const T = parseFloat(el.style.top);
    const h = heightOf(el);
    if (Number.isNaN(T) || !h) return;
    const p = pageOf(el.dataset.rid!);
    const limit = p * geo.pitch + geo.mt + geo.wH;
    const a = limit - T;
    if (h <= a + 0.5) return;
    el.style.clipPath = `inset(0 0 ${h - a}px 0)`;
    const textareas = el.querySelectorAll('textarea');
    for (let k = 1; ; k++) {
      const s0 = a + (k - 1) * geo.wH;
      if (s0 >= h - 0.5) break;
      need = Math.max(need, p + k + 1);
      const c = el.cloneNode(true) as HTMLElement;
      c.removeAttribute('data-rid');
      c.classList.remove('sel', 'editing');
      c.classList.add('mcont');
      c.style.top = `${T + k * (geo.pitch - geo.wH)}px`;
      c.style.pointerEvents = 'none';
      c.style.clipPath = `inset(${s0}px 0 ${Math.max(0, h - s0 - geo.wH)}px 0)`;
      c.querySelectorAll('.mcaret,.mplus').forEach((n) => n.remove());
      c.querySelectorAll('textarea').forEach((t, i) => ((t as HTMLTextAreaElement).value = (textareas[i] as HTMLTextAreaElement).value));
      el.parentElement!.appendChild(c);
    }
  });
  return need;
}

/** Elementy (węzły i puste miejsca) należące wprost do ciągu `seq` (także w wierszach złamanego wzoru i w opakowaniu definicji). */
function ownKids(root: HTMLElement, sel: string, seq: HTMLElement = root): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(sel)).filter((e) => e.closest('[data-seq]') === seq);
}

const clampN = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const rowHeight = (fs: number): number => Math.round(fs * 1.6) + 8;

export const SheetView = forwardRef<SheetHandle, Props>(function SheetView(
  { sheet, onChange, epoch, zoom, view, gridVisible, initialScroll, onScroll, onZoom, onViewWidth, wheelZoomStep, onEditChange, onSelectChange },
  handleRef,
) {
  const data: SheetData = sheet.data;
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const prevZoom = useRef(zoom);
  /** punkt arkusza pod kursorem myszy podczas powiększania kółkiem */
  const zoomAnchor = useRef<{ px: number; py: number; cx: number; cy: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const [plus, setPlus] = useState<{ x: number; y: number } | null>(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);
  /** trwa przenoszenie: stały kursor i ramka niezależnie od tego, co jest pod wskaźnikiem (pole przyciąga się do siatki) */
  const [moving, setMoving] = useState(false);

  /** układ arkusza: marginesy, siatka, strony; współrzędne pól są względem obszaru pisania (strony jedna pod drugą) */
  const [needPages, setNeedPages] = useState(1);
  const geo = geometry(data, view, plus?.y, needPages);
  const { G, ROW } = geo;
  const pw = geo.xMax;
  const phT = geo.yMax;
  const pages = geo.pages;
  const snap = (v: number): number => Math.round(v / G) * G;

  // najnowszy stan dla nasłuchu zdarzeń okna i klawiatury
  const st = useRef({ plus, edit, selected, data, zoom, geo, needPages });
  st.current = { plus, edit, selected, data, zoom, geo, needPages };

  const evals = useMemo<Map<string, RegionEval>>(() => {
    try {
      return evalSheet(data);
    } catch {
      return new Map();
    }
  }, [data]);
  const evalsRef = useRef(evals);
  evalsRef.current = evals;
  /** pole, w którym właśnie wpisano „=”: gdy wynik ma jednostkę, kursor przeskakuje na jej koniec */
  const jumpUnit = useRef<string | null>(null);
  // w trakcie edycji reszta arkusza nie jest przeliczana: pokazujemy stan sprzed edycji, a odświeżamy po jej zakończeniu
  const frozen = useRef(evals);
  if (!edit) frozen.current = evals;
  /** ostatni poprawny wynik edytowanego pola: w trakcie edycji błędy nie są pokazywane, tylko po zatwierdzeniu */
  const lastGood = useRef<{ id: string; res: ResultView | undefined } | null>(null);
  const evalFor = (id: string): RegionEval | undefined => {
    if (!edit) lastGood.current = null;
    if (edit && edit.id !== id) return frozen.current.get(id) ?? evals.get(id);
    const ev = evals.get(id);
    if (!edit || !ev) return ev;
    if (lastGood.current?.id !== id) {
      // start edycji: poprzednim poprawnym wynikiem jest tylko wynik sprzed edycji (jeśli pole nie miało błędu)
      const before = frozen.current.get(id)?.res;
      lastGood.current = { id, res: before && !before.error ? before : undefined };
    }
    if (!ev.res?.error) {
      lastGood.current = { id, res: ev.res };
      return ev;
    }
    const prev = lastGood.current?.id === id ? lastGood.current.res : undefined;
    return { kinds: ev.kinds, res: prev && !prev.error ? prev : {} };
  };
  /** początkowy stan kursora przed serią spacji (powrót po zaznaczeniu całości) */
  const spaceOrigin = useRef<Caret | null>(null);

  // przywrócenie przewijania tej zakładki
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollLeft = initialScroll.left;
      el.scrollTop = initialScroll.top;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pola stoją na siatce tak, by dół liter (linia bazowa) leżał na linii siatki: położenie pionowe wyliczamy z pomiaru
  useLayoutEffect(() => {
    const z = zoomRef.current;
    const fsz = st.current.data.options.fontSize;
    pageRef.current?.querySelectorAll<HTMLElement>('[data-rid]').forEach((el) => alignMath(el, z));
    pageRef.current?.querySelectorAll<HTMLElement>('[data-rid]').forEach((el) => {
      const r = st.current.data.regions.find((x) => x.id === el.dataset.rid);
      if (!r) return;
      const probe = el.querySelector('.mbase');
      const b = probe ? (probe.getBoundingClientRect().top - el.getBoundingClientRect().top) / z : 4 + 1.075 * (r.fontSize ?? fsz);
      const dy = drag && selected.includes(r.id) ? drag.dy : 0;
      el.style.top = `${Math.round(st.current.geo.map(r.x, r.y + dy).Y - b)}px`;
    });
    const inner = pageRef.current?.querySelector<HTMLElement>('[data-inner]');
    if (inner) {
      const g = st.current.geo;
      const regs = st.current.data.regions;
      const n = splitAcrossPages(inner, g, (el) => el.offsetHeight, (rid) => Math.max(0, Math.floor(((regs.find((x) => x.id === rid)?.y ?? 0) + (drag && selected.includes(rid) ? drag.dy : 0)) / g.wH + 1e-9)));
      if (n !== needPages) setNeedPages(n);
    }
  });

  // plusik ma być widoczny
  useEffect(() => {
    if (plus) (pageRef.current?.querySelector('.mplus') as HTMLElement | null)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [plus]);

  // kursor zapamiętany dla każdego stanu historii – po cofnięciu wraca tam, gdzie był
  const caretByMark = useRef(new Map<number, { id: string; target: 'body' | 'unit'; caret: ME.Caret }>());
  const recEpoch = useRef(epoch);
  useEffect(() => {
    // render po cofnięciu/ponowieniu nosi jeszcze stary kursor – nie wolno go przypisać przywróconemu stanowi
    if (recEpoch.current !== epoch) {
      recEpoch.current = epoch;
      return;
    }
    if (edit && !edit.rc) caretByMark.current.set(sheet.mark(), { id: edit.id, target: edit.target, caret: edit.caret });
  });

  // cofnięcie/ponowienie: stare zaznaczenie i kursor mogą wskazywać nieistniejące pola
  useEffect(() => {
    const ec = st.current.edit;
    const r = ec && sheet.data.regions.find((x) => x.id === ec.id);
    // edycja trwa dalej (kursor na końcu), jeśli pole nadal istnieje po cofnięciu
    if (ec && r && r.kind === 'math') {
      const nodes = ec.target === 'unit' ? r.unit ?? [] : r.body;
      const saved = caretByMark.current.get(sheet.mark());
      const caret = saved && saved.id === ec.id && saved.target === ec.target ? ME.fixCaret(nodes, saved.caret) : ME.caretAtEnd(nodes);
      setEdit({ id: ec.id, target: ec.target, caret });
    }
    else setEdit(null);
    setSelected([]);
    setPlus(null);
    spaceOrigin.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch]);

  // zmiana widoku (strona/szkic) przestawia układ: kończymy edycję i czyścimy zaznaczenie
  const prevView = useRef(view);
  useEffect(() => {
    if (prevView.current === view) return;
    prevView.current = view;
    if (st.current.edit) finishEdit();
    setSelected([]);
    setPlus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // zmiana powiększenia zachowuje punkt na środku widoku
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const k = zoom / prevZoom.current;
    prevZoom.current = zoom;
    const a = zoomAnchor.current;
    zoomAnchor.current = null;
    if (el && a && pageRef.current) {
      // powiększanie kółkiem: punkt arkusza pod kursorem myszy zostaje pod kursorem
      const pr = pageRef.current.getBoundingClientRect();
      el.scrollLeft += pr.left + a.px * zoom - a.cx;
      el.scrollTop += pr.top + a.py * zoom - a.cy;
      return;
    }
    if (!el || k === 1) return;
    el.scrollLeft = (el.scrollLeft + el.clientWidth / 2) * k - el.clientWidth / 2;
    el.scrollTop = (el.scrollTop + el.clientHeight / 2) * k - el.clientHeight / 2;
  }, [zoom]);

  // szerokość widoku (dla „Dopasuj szerokość”)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const report = () => onViewWidth(el.clientWidth);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onViewWidth]);

  // Ctrl + kółko = powiększenie (nasłuch nie-pasywny, żeby zatrzymać powiększanie całej strony przez przeglądarkę)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const f = 1 + wheelZoomStep / 100;
      const old = zoomRef.current;
      const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, e.deltaY < 0 ? old * f : old / f));
      if (z === old) return;
      const pr = pageRef.current?.getBoundingClientRect();
      if (pr) zoomAnchor.current = { px: (e.clientX - pr.left) / old, py: (e.clientY - pr.top) / old, cx: e.clientX, cy: e.clientY };
      onZoom(z);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onZoom, wheelZoomStep]);

  // kursor edytowanego pola ma być widoczny
  useEffect(() => {
    if (!edit) return;
    const c = pageRef.current?.querySelector('.mcaret');
    if (c) (c as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [edit]);

  // pole tekstowe dostaje fokus po założeniu
  useEffect(() => {
    if (!edit) return;
    const reg = data.regions.find((r) => r.id === edit.id);
    if (reg?.kind !== 'text') return;
    const ta = pageRef.current?.querySelector<HTMLTextAreaElement>(`[data-rid="${edit.id}"] textarea`);
    if (ta && document.activeElement !== ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }, [edit, data.regions]);

  const selKey = selected.join(',');
  useEffect(() => {
    onSelectChange?.(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey]);

  const editId0 = edit?.id ?? null;
  useEffect(() => {
    onEditChange?.(editId0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId0]);

  // ekran dotykowy: ukryte pole tekstowe otwiera klawiaturę ekranową dla wzorów (zdarzenia klawiszy przekazujemy do zwykłej obsługi klawiatury)
  const kbdRef = useRef<HTMLInputElement>(null);
  const touchKbd = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const focusSheet = () => {
    const s0 = st.current;
    const reg = s0.edit && s0.data.regions.find((r) => r.id === s0.edit!.id);
    if (touchKbd() && kbdRef.current && ((reg && reg.kind === 'math') || (!s0.edit && s0.plus))) kbdRef.current.focus({ preventScroll: true });
    else scrollRef.current?.focus({ preventScroll: true });
  };
  const kbdKey = (key: string) => kbdRef.current?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  /** kilka znaków naraz (np. z podpowiedzi klawiatury): po jednym, by każdy widział stan po poprzednim */
  const kbdFeed = (keys: string[]) => {
    if (!keys.length) return;
    kbdKey(keys[0]);
    if (keys.length > 1) setTimeout(() => kbdFeed(keys.slice(1)), 0);
  };
  useEffect(() => {
    if (!touchKbd()) return;
    const reg = edit && data.regions.find((r) => r.id === edit.id);
    if ((reg && reg.kind === 'math') || (!edit && plus)) kbdRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit, plus]);

  /** punkt ekranu → współrzędne na płachcie (px, bez marginesów i przerw między kartkami) */
  const toRaw = (cx: number, cy: number) => {
    const r = pageRef.current!.getBoundingClientRect();
    return { x: (cx - r.left) / st.current.zoom, y: (cy - r.top) / st.current.zoom };
  };
  /** punkt ekranu → współrzędne pól (obszar pisania, strony jedna pod drugą) */
  const toPage = (cx: number, cy: number, clamp = false) => {
    const q = toRaw(cx, cy);
    return st.current.geo.inv(q.x, q.y, clamp);
  };

  // ---------------------------------------------------------------------------------------------
  // Zmiany danych
  // ---------------------------------------------------------------------------------------------

  /** Wykonuje działanie edycyjne na edytowanym zapisie (wzór albo jednostka) jako (scalany) krok historii. */
  const run = (fn: (ed: Ed) => void, label = 'Edycja wzoru', keepChain = false) => {
    const ec = st.current.edit;
    if (!ec) return;
    if (!keepChain) spaceOrigin.current = null;
    let caret: Caret = ec.caret;
    const changed = sheet.commit(
      label,
      (d) => {
        const r = d.regions.find((x) => x.id === ec.id);
        if (!r || r.kind !== 'math') return;
        const unit = ec.target === 'unit';
        if (unit) r.unit ??= [];
        const ed: Ed = { body: unit ? r.unit! : r.body, result: unit ? false : r.result, caret: JSON.parse(JSON.stringify(ec.caret)) };
        fn(ed);
        if (!unit) r.result = ed.result;
        caret = ed.caret;
      },
    );
    const reg = sheet.data.regions.find((x) => x.id === ec.id);
    const seq = reg ? (ec.target === 'unit' ? reg.unit ?? [] : reg.body) : [];
    setEdit({ id: ec.id, target: ec.target, caret: ME.fixCaret(seq, caret) });
    if (changed) onChange();
  };

  /** Zakłada pole matematyczne w punkcie i wpisuje pierwszy znak. */
  const createAt = (pos: { x: number; y: number }, key: string) => {
    const id = newId('r');
    let caret: Caret | null = null;
    const changed = sheet.commit(
      'Dodaj pole',
      (d) => {
        const r: Region = { id, kind: 'math', x: pos.x, y: pos.y, body: [], text: '', result: false, unit: null, fontSize: null, precision: null, notation: null, zeros: null };
        const ed: Ed = { body: r.body, result: false, caret: ME.caretAtEnd([]) };
        if (!ME.typeKey(ed, key) || !r.body.length) return;
        r.result = ed.result;
        caret = ed.caret;
        d.regions.push(r);
      },
    );
    if (changed && caret) {
      setPlus(null);
      setSelected([]);
      setEdit({ id, target: 'body', caret });
      onChange();
    }
  };

  /** Puste pole matematyczne z jednym miejscem na wpisanie (placeholder). */
  const createMath = (pos: { x: number; y: number }) => {
    const id = newId('r');
    sheet.commit('Dodaj pole', (d) => {
      d.regions.push({ id, kind: 'math', x: pos.x, y: pos.y, body: [], text: '', result: false, unit: null, fontSize: null, precision: null, notation: null, zeros: null });
    });
    setPlus(null);
    setSelected([]);
    setEdit({ id, target: 'body', caret: ME.caretAtEnd([]) });
    onChange();
  };

  const createText = (pos: { x: number; y: number }) => {
    const id = newId('r');
    sheet.commit('Dodaj tekst', (d) => {
      d.regions.push({ id, kind: 'text', x: pos.x, y: pos.y, body: [], text: '', result: false, unit: null, fontSize: null, precision: null, notation: null, zeros: null });
    });
    // pusty tekst nie zmienia danych tak, by przetrwać; dlatego dodajemy go od razu i usuwamy przy opuszczeniu, jeśli pozostanie pusty
    setPlus(null);
    setSelected([]);
    setEdit({ id, target: 'body', caret: ME.caretAtEnd([]) });
    onChange();
  };

  const removeRegions = (ids: string[], label: string) => {
    if (!ids.length) return;
    if (sheet.commit(label, (d) => (d.regions = d.regions.filter((r) => !ids.includes(r.id))))) onChange();
  };

  /** Poprawia wpisaną jednostkę wyniku do postaci zgodnej z wynikiem (albo wraca do jednostki automatycznej). */
  const normalizeUnit = (id: string) => {
    const res = evalsRef.current.get(id)?.res;
    const fixed = res && !res.error && res.unitNodes ? JSON.parse(JSON.stringify(res.unitNodes)) : null;
    const changed = sheet.commit('Jednostka wyniku', (d) => {
      const x = d.regions.find((q) => q.id === id);
      if (!x) return;
      if (!x.unit || !x.unit.length) x.unit = null;
      else if (fixed) x.unit = fixed;
    });
    if (changed) onChange();
  };

  /** Kończy edycję; puste pole znika, a wpisana jednostka wyniku jest korygowana do postaci poprawnej. */
  const finishEdit = (keepSelected = false) => {
    const ec = st.current.edit;
    if (!ec) return;
    spaceOrigin.current = null;
    const r = st.current.data.regions.find((x) => x.id === ec.id);
    setEdit(null);
    if (!r) return;
    if (ec.target === 'unit') {
      normalizeUnit(r.id);
      if (keepSelected) setSelected([r.id]);
      return;
    }
    const empty = r.kind === 'math' ? r.body.length === 0 : r.text.trim() === '';
    if (empty) removeRegions([r.id], 'Usuń puste pole');
    else if (keepSelected) setSelected([r.id]);
  };

  const beginEdit = (id: string, caret?: Caret, target: 'body' | 'unit' = 'body') => {
    const cur = st.current.edit;
    if (cur && cur.id !== id) finishEdit();
    else if (cur && cur.target !== target) finishEdit();
    const r = st.current.data.regions.find((x) => x.id === id);
    spaceOrigin.current = null;
    setEdit({ id, target, caret: caret ?? (r?.kind === 'math' ? ME.caretAtEnd(r.body) : ME.caretAtEnd([])) });
    setSelected([]);
    setPlus(null);
  };

  /** Zapisuje wyświetlaną (automatyczną lub poprawioną) jednostkę wyniku jako edytowalną, by można ją było zmieniać. */
  const materializeUnit = (id: string) => {
    const nodes = evalsRef.current.get(id)?.res?.unitNodes;
    if (!nodes) return;
    const copy = JSON.parse(JSON.stringify(nodes));
    if (sheet.commit('Jednostka wyniku', (d) => d.regions.forEach((x) => x.id === id && (x.unit = copy)))) onChange();
  };

  /**
   * Strzałka w lewo/prawo podczas edycji. Na brzegu wzoru: z początku jednostki wracamy na koniec wzoru, z końca
   * wzoru wchodzimy na początek jednostki wyniku (albo za wynik), a z krańców całości zatwierdzamy pole.
   */
  /** Komórki aktualnie pokazanego wyniku (do kursora w wyniku); null, gdy wyniku nie ma. */
  const resInfo = (id: string) => {
    const reg = st.current.data.regions.find((x) => x.id === id);
    if (!reg || reg.kind !== 'math' || !reg.result) return null;
    const res = evalFor(id)?.res;
    if (!res || (!res.num && !res.mat)) return null;
    return { cells: resCells(res), rows: res.mat ? res.mat.r : 1, cols: res.mat ? res.mat.c : 1, common: !!res.unitNodes };
  };

  /** Ruch kursora w wyniku (strzałki, z Shift – zaznaczanie). Poza wynikiem: wyjście z pola albo do jednostki. */
  const rcMove = (dir: 'left' | 'right' | 'up' | 'down', extend: boolean) => {
    const ec = st.current.edit;
    if (!ec || !ec.rc) return;
    const info = resInfo(ec.id);
    const reg = st.current.data.regions.find((x) => x.id === ec.id);
    if (!info || !reg || reg.kind !== 'math') return;
    const total = info.cells.length;
    const len = (i: number) => cellLen(info.cells[i]);
    let { cell, pos } = ec.rc;
    let anchor = ec.rc.anchor ?? null;
    if (!extend && anchor) {
      // bez Shift zaznaczenie zwija się do swojego brzegu
      if (dir === 'left' || dir === 'right') {
        const a = anchor.cell * 1e6 + anchor.pos;
        const b = cell * 1e6 + pos;
        const lo = a < b ? anchor : { cell, pos };
        const hi = a < b ? { cell, pos } : anchor;
        const e = dir === 'left' ? lo : hi;
        setEdit({ ...ec, rc: { cell: e.cell, pos: e.pos } });
        return;
      }
      anchor = null;
    }
    const start = { cell, pos };
    let exit = false;
    if (dir === 'right') {
      if (pos < len(cell)) pos++;
      else if (cell + 1 < total) {
        cell++;
        pos = 0;
      } else exit = true;
    } else if (dir === 'left') {
      if (pos > 0) pos--;
      else if (cell > 0) {
        cell--;
        pos = len(cell);
      } else exit = true;
    } else {
      const r = Math.floor(cell / info.cols);
      const nr = r + (dir === 'down' ? 1 : -1);
      if (nr < 0 || nr >= info.rows || info.rows === 1) exit = true;
      else {
        cell = nr * info.cols + (cell % info.cols);
        pos = Math.min(pos, len(cell));
      }
    }
    if (exit) {
      if (extend) return;
      if (dir === 'up' || dir === 'down') leaveEdit(dir);
      else if (dir === 'left') setEdit({ id: ec.id, target: 'body', caret: ME.caretAtEnd(reg.body) });
      else if (info.common) {
        materializeUnit(ec.id);
        setEdit({ id: ec.id, target: 'unit', caret: { path: [], i: 0, anchor: null, res: false } });
      } else leaveEdit('right');
      return;
    }
    if (extend && !anchor) anchor = start;
    if (anchor && anchor.cell === cell && anchor.pos === pos) anchor = null;
    setEdit({ ...ec, rc: { cell, pos, anchor } });
  };

  // po wpisaniu „=” kursor od razu staje na końcu jednostki wyniku (jeśli wynik ją ma)
  useEffect(() => {
    const id = jumpUnit.current;
    if (!id) return;
    const ec = st.current.edit;
    if (!ec || ec.id !== id || ec.target !== 'body' || !ec.caret.res || ec.rc) {
      jumpUnit.current = null;
      return;
    }
    const res = evals.get(id)?.res;
    jumpUnit.current = null;
    if (!res || res.error || !res.unitNodes) return;
    materializeUnit(id);
    const u = st.current.data.regions.find((x) => x.id === id);
    setEdit({ id, target: 'unit', caret: ME.caretAtEnd(u?.kind === 'math' ? u.unit ?? res.unitNodes : res.unitNodes) });
  }, [evals, edit]);

  const arrow = (dir: 'left' | 'right') => {
    const ec = st.current.edit;
    if (!ec) return;
    const reg = st.current.data.regions.find((x) => x.id === ec.id);
    if (!reg || reg.kind !== 'math') return;
    const info = ec.target === 'body' ? resInfo(ec.id) : null;
    if (ec.rc) {
      rcMove(dir, false);
      return;
    }
    if (dir === 'left' && ec.target === 'body' && ec.caret.res && info) {
      // z kursora za wynikiem: do jednostki wyniku albo na koniec ostatniej liczby
      if (info.common) {
        materializeUnit(ec.id);
        const u = st.current.data.regions.find((x) => x.id === ec.id);
        setEdit({ id: ec.id, target: 'unit', caret: ME.caretAtEnd(u?.kind === 'math' ? u.unit ?? evalsRef.current.get(ec.id)?.res?.unitNodes ?? [] : []) });
      } else {
        const last = info.cells.length - 1;
        setEdit({ id: ec.id, target: 'body', caret: ME.caretAtEnd(reg.body), rc: { cell: last, pos: cellLen(info.cells[last]) } });
      }
      return;
    }
    if (dir === 'right' && ec.target === 'body' && ec.caret.res) {
      leaveEdit('right');
      return;
    }
    let edge: 'edge' | undefined;
    run((ed) => {
      edge = dir === 'left' ? ME.moveLeft(ed) : ME.moveRight(ed);
    }, 'Kursor');
    if (!edge) return;
    if (dir === 'left') {
      if (ec.target === 'unit') {
        normalizeUnit(ec.id);
        const fresh = sheet.data.regions.find((x) => x.id === ec.id);
        const inf = resInfo(ec.id);
        // z początku jednostki wracamy na koniec ostatniej liczby wyniku
        if (inf) {
          const last = inf.cells.length - 1;
          setEdit({ id: ec.id, target: 'body', caret: ME.caretAtEnd(fresh?.kind === 'math' ? fresh.body : []), rc: { cell: last, pos: cellLen(inf.cells[last]) } });
        } else setEdit({ id: ec.id, target: 'body', caret: ME.caretAtEnd(fresh?.body ?? []) });
      } else leaveEdit('left');
      return;
    }
    if (ec.target === 'unit' || !reg.result) {
      leaveEdit('right');
      return;
    }
    if (info) setEdit({ id: ec.id, target: 'body', caret: ME.caretAtEnd(reg.body), rc: { cell: 0, pos: 0 } });
    else if (evalsRef.current.get(ec.id)?.res?.unitNodes) {
      materializeUnit(ec.id);
      setEdit({ id: ec.id, target: 'unit', caret: { path: [], i: 0, anchor: null, res: false } });
    } else if (!ec.caret.res) run(ME.caretToResult, 'Kursor');
    else leaveEdit('right');
  };

  /** Zatwierdza pole i stawia plusik po wskazanej jego stronie (Enter: pod, Tab: z prawej, strzałki: z odpowiedniej strony). */
  const leaveEdit = (dir: 'down' | 'right' | 'left' | 'up') => {
    const ec = st.current.edit;
    if (!ec) return;
    const reg = st.current.data.regions.find((x) => x.id === ec.id);
    const el = pageRef.current?.querySelector<HTMLElement>(`[data-rid="${ec.id}"]`);
    let bottom = 0;
    let right = 0;
    let top = 0;
    if (el) {
      const b = el.getBoundingClientRect();
      const pr = toPage(b.right, b.bottom);
      const pt = toPage(b.left, b.top);
      right = pr.x;
      bottom = pr.y;
      top = pt.y;
    }
    finishEdit();
    setSelected([]);
    if (!reg) return;
    const empty = reg.kind === 'math' ? reg.body.length === 0 : reg.text.trim() === '';
    let x = reg.x;
    let y = reg.y;
    if (!empty) {
      if (dir === 'down') y = reg.y + G * Math.max(2, Math.ceil((bottom - reg.y) / G) + 1);
      else if (dir === 'up') y = Math.min(reg.y - 2 * G, Math.floor((top - 12) / G) * G);
      else if (dir === 'right') x = Math.ceil(right / G) * G + G;
      else x = reg.x - 2 * G;
    }
    setPlus({ x: clampN(x, 0, pw), y: clampN(y, 0, phT - G) });
  };

  /** Backspace w pustym polu: usuwa pole, plusik zostaje w jego miejscu. */
  const deleteEmptyRegion = (id: string) => {
    const reg = st.current.data.regions.find((x) => x.id === id);
    if (!reg) return;
    setEdit(null);
    removeRegions([id], 'Usuń puste pole');
    setPlus({ x: reg.x, y: reg.y });
  };

  // ---------------------------------------------------------------------------------------------
  // Mysz
  // ---------------------------------------------------------------------------------------------

  /**
   * Symbol działania pod wskaźnikiem: znaki + − · := ᵀ !, kreska ułamka, daszek potęgi, znak i kreska pierwiastka,
   * nawiasy, kreski wyznacznika i macierzy. Każdy ma w DOM atrybut `data-opidx` (numer węzła w jego ciągu).
   * Cienkie elementy mają powiększony obszar trafienia; przy nakładaniu wygrywa najmniejszy.
   */
  const findOp = (cx: number, cy: number, regionEl: HTMLElement): HitPos | null => {
    let best: { el: HTMLElement; area: number } | null = null;
    // wskaźnik nad zawartością podwzoru (np. stopień pierwiastka, licznik) – to nie jest klik w symbol
    const under = document.elementFromPoint(cx, cy) as HTMLElement | null;
    const underSeq = under && regionEl.contains(under) ? under.closest<HTMLElement>('[data-seq]') : null;
    for (const el of Array.from(regionEl.querySelectorAll<HTMLElement>('[data-opidx]'))) {
      if (el.closest('[data-res]')) continue;
      const own = el.closest<HTMLElement>('[data-seq]');
      if (underSeq && own && underSeq !== own && own.contains(underSeq)) continue;
      const b = el.getBoundingClientRect();
      let x0 = b.left;
      let x1 = b.right;
      let y0 = b.top;
      let y1 = b.bottom;
      const zone = el.dataset.opzone;
      if (zone === 'top') {
        y1 = y0 + 5;
        y0 -= 4;
      } else if (zone === 'edges') {
        // nawiasy macierzy: pasy przy lewej i prawej krawędzi
        if (!((cx >= x0 - 3 && cx <= x0 + 9) || (cx <= x1 + 3 && cx >= x1 - 9))) continue;
      } else {
        x0 -= 3;
        x1 += 3;
        y0 -= 3;
        y1 += 3;
      }
      if (cx < x0 || cx > x1 || cy < y0 || cy > y1) continue;
      const area = zone === 'edges' ? 1e9 : (x1 - x0) * (y1 - y0);
      if (!best || area < best.area) best = { el, area };
    }
    if (!best) return null;
    const el = best.el;
    const seq = el.closest<HTMLElement>('[data-seq]');
    if (!seq) return null;
    const parts = seq.dataset.seq!.split('.');
    let side: 0 | 1 | undefined = el.dataset.opside === undefined ? undefined : (Number(el.dataset.opside) as 0 | 1);
    if (el.dataset.opzone === 'edges') side = cx < el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2 ? 0 : 1;
    return { path: parts.slice(1).map(Number), i: Number(el.dataset.opidx), root: parts[0], op: true, side };
  };

  /** Pozycja we wzorze pod wskaźnikiem (do ustawienia kursora i zaznaczania tekstu). */
  const hitTest = (cx: number, cy: number, rid: string): HitPos | null => {
    const regionEl = pageRef.current?.querySelector<HTMLElement>(`[data-rid="${rid}"]`);
    const top = regionEl?.querySelector<HTMLElement>('[data-seq="r"]');
    if (!regionEl || !top) return null;
    const topLen = ownKids(top, '[data-ni]').length;
    const el = document.elementFromPoint(cx, cy) as HTMLElement | null;
    // szara kreska poziomu przy linii programu: kursor na końcu tej linii, a następna linia dostanie wybrany poziom
    const gut = el && regionEl.contains(el) ? el.closest<HTMLElement>('[data-gut],[data-blk]') : null;
    if (gut) {
      const key = gut.dataset.gutseq!;
      const lineEl = regionEl.querySelector<HTMLElement>(`[data-seq="${key}"]`);
      const parts = key.split('.');
      if (gut.dataset.blk !== undefined) return { path: parts.slice(1).map(Number), i: 0, root: parts[0], blk: 2 as const, gut: true };
      return { path: parts.slice(1).map(Number), i: lineEl ? ownKids(lineEl, '[data-ni]').length : 0, root: parts[0], lvl: Number(gut.dataset.gut), gut: true };
    }
    const opHit = findOp(cx, cy, regionEl);
    if (opHit) return opHit;
    const inUnit = !!el && regionEl.contains(el) && !!el.closest('[data-unit]');
    // punkt w liczbach wyniku: najbliższa komórka i pozycja między jej znakami
    const resEl = el && regionEl.contains(el) && !inUnit ? el.closest<HTMLElement>('[data-res]') : null;
    if (resEl && !el!.closest('[data-seq]')?.closest('[data-res]')) {
      const cellEls = Array.from(resEl.querySelectorAll<HTMLElement>('[data-rcell]'));
      let best: HTMLElement | null = null;
      let bd = Infinity;
      for (const ce of cellEls) {
        const b = ce.getBoundingClientRect();
        const dx = cx < b.left ? b.left - cx : cx > b.right ? cx - b.right : 0;
        const dy = cy < b.top ? b.top - cy : cy > b.bottom ? cy - b.bottom : 0;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = ce;
        }
      }
      if (best) {
        const glyphs = Array.from(best.querySelectorAll<HTMLElement>(':scope > [data-rp]'));
        let pos = glyphs.length;
        for (const g of glyphs) {
          const b = g.getBoundingClientRect();
          if (cx < b.left + b.width / 2) {
            pos = Number(g.dataset.rp);
            break;
          }
        }
        return { path: [], i: topLen, res: true, rc: { cell: Number(best.dataset.rcell), pos } };
      }
    }
    if (el && regionEl.contains(el) && el.closest('[data-res]') && !inUnit && !el.closest('[data-seq]')?.closest('[data-res]')) return { path: [], i: topLen, res: true };
    let seq: HTMLElement | null = el && regionEl.contains(el) ? el.closest<HTMLElement>('[data-seq]') : null;
    if (!seq) {
      const r = top.getBoundingClientRect();
      if (cx >= r.right) {
        const resEl = regionEl.querySelector('[data-res]');
        return { path: [], i: topLen, res: !!resEl && cx > (resEl as HTMLElement).getBoundingClientRect().left };
      }
      if (cx < r.left) return { path: [], i: 0 };
      seq = top;
    }
    const parts = seq.dataset.seq!.split('.');
    const root = parts[0];
    const path = parts.slice(1).map(Number);
    const lineEls = Array.from(seq.querySelectorAll<HTMLElement>(':scope > .mline'));
    let scope: HTMLElement[] = [seq];
    let lastLine = true;
    if (lineEls.length) {
      // złamany wzór: najpierw wiersz najbliższy wskaźnikowi w pionie
      let bi = 0;
      let bd = Infinity;
      lineEls.forEach((l, k) => {
        const b = l.getBoundingClientRect();
        const d = cy < b.top ? b.top - cy : cy > b.bottom ? cy - b.bottom : 0;
        if (d < bd) {
          bd = d;
          bi = k;
        }
      });
      scope = [lineEls[bi]];
      lastLine = bi === lineEls.length - 1;
    }
    const kids = ownKids(scope[0], '[data-ni],[data-slot]', seq);
    const nodeCount = ownKids(seq, '[data-ni]').length;
    let i = lineEls.length ? (lastLine ? nodeCount : kids.length ? Number(kids[kids.length - 1].dataset.ni ?? kids[kids.length - 1].dataset.slot) : 0) : nodeCount;
    for (const k of kids) {
      const b = k.getBoundingClientRect();
      if (cx < b.left + b.width / 2) {
        i = Number(k.dataset.ni ?? k.dataset.slot);
        break;
      }
    }
    return { path, i, root };
  };

  const trackMouse = (onMove: (e: MouseEvent) => void, onUp: (e: MouseEvent) => void) => {
    const move = (e: MouseEvent) => onMove(e);
    const up = (e: MouseEvent) => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      onUp(e);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  /** Rozpoczyna edycję pola w punkcie ekranu (kliknięcie albo plusik wchodzący w pole); zwraca punkt startu. */
  const openAt = (rid: string, cx: number, cy: number): { start: HitPos; target: 'body' | 'unit' } | null => {
    const reg = st.current.data.regions.find((r) => r.id === rid);
    if (!reg || reg.kind !== 'math') return null;
    const start = hitTest(cx, cy, rid) ?? { path: [], i: reg.body.length, root: 'r' };
    let target: 'body' | 'unit' = start.root === 'u' ? 'unit' : 'body';
    let first: Caret = { path: start.path, i: start.i, anchor: null, res: false, ...(start.op ? { op: true, side: start.side } : {}), ...(start.lvl !== undefined ? { lvl: start.lvl } : {}), ...(start.blk ? { blk: start.blk } : {}) };
    if (target === 'body' && start.rc && reg.result) {
      beginEdit(rid, ME.caretAtEnd(reg.body), 'body');
      setEdit({ id: rid, target: 'body', caret: ME.caretAtEnd(reg.body), rc: { cell: start.rc.cell, pos: start.rc.pos } });
      return { start, target };
    }
    if (target === 'body' && start.res && reg.result) {
      if (evalsRef.current.get(rid)?.res?.unitNodes) {
        target = 'unit';
        first = { path: [], i: 0, anchor: null, res: false };
      } else first = { path: [], i: reg.body.length, anchor: null, res: true };
    }
    if (target === 'unit') materializeUnit(rid);
    beginEdit(rid, first, target);
    return { start, target };
  };

  const startTextSelect = (e: React.MouseEvent, rid: string) => {
    const o = openAt(rid, e.clientX, e.clientY);
    if (!o) return;
    const { start, target } = o;
    trackMouse(
      (ev) => {
        const cur = hitTest(ev.clientX, ev.clientY, rid);
        if (start.rc) {
          // przeciąganie w wyniku: zaznaczanie znaków albo komórek
          if (!cur?.rc) return;
          const same = cur.rc.cell === start.rc.cell && cur.rc.pos === start.rc.pos;
          const r0 = st.current.data.regions.find((x) => x.id === rid);
          if (r0 && r0.kind === 'math') setEdit({ id: rid, target: 'body', caret: ME.caretAtEnd(r0.body), rc: { ...cur.rc, anchor: same ? null : start.rc } });
          return;
        }
        if (start.gut && start.lvl === undefined) return; // lewa kreska bloku: bez przeciągania; szczelina między szarymi kreskami zaczyna zaznaczanie linii
        if (!cur || cur.res || (cur.root ?? 'r') !== (start.root ?? 'r')) return;
        let from: HitPos = start;
        if (start.op) {
          // przeciąganie od symbolu działania: zaznaczenie zaczyna się przed nim albo za nim (zależnie od kierunku)
          const same = cur.path.length === start.path.length && cur.path.every((v, k) => v === start.path[k]);
          if (same && cur.op && cur.i === start.i && cur.side === start.side) return;
          from = { path: start.path, i: same && cur.i <= start.i ? start.i + 1 : start.i, root: start.root };
        }
        const rr = st.current.data.regions.find((x) => x.id === rid);
        const ls = rr && rr.kind === 'math' && target === 'body' ? ME.lineSelectionBetween(rr.body, from, cur) : null;
        if (ls) {
          setEdit({ id: rid, target, caret: ls });
          return;
        }
        if (start.gut) return;
        let cs = rr && rr.kind === 'math' && target === 'body' ? ME.cellSelectionBetween(rr.body, from, cur) : null;
        if (!cs && rr && rr.kind === 'math' && target === 'body') {
          // wskaźnik między komórkami (ale wewnątrz macierzy): zaznacz najbliższą komórkę, a nie całą macierz
          const matEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.mmat');
          if (matEl) {
            let best: DOMRect | null = null;
            let bd = Infinity;
            for (const ce of Array.from(matEl.children)) {
              const b = ce.getBoundingClientRect();
              const dx = ev.clientX < b.left ? b.left - ev.clientX : ev.clientX > b.right ? ev.clientX - b.right : 0;
              const dy = ev.clientY < b.top ? b.top - ev.clientY : ev.clientY > b.bottom ? ev.clientY - b.bottom : 0;
              if (dx * dx + dy * dy < bd) {
                bd = dx * dx + dy * dy;
                best = b;
              }
            }
            const near = best ? hitTest(best.left + best.width / 2, best.top + best.height / 2, rid) : null;
            if (near) {
              cs = ME.cellSelectionBetween(rr.body, from, near);
              const inBest = !!best && ev.clientX >= best.left && ev.clientX <= best.right && ev.clientY >= best.top && ev.clientY <= best.bottom;
              if (!cs && !inBest && JSON.stringify(near.path) === JSON.stringify(from.path)) {
                // przeciągnięcie z komórki poza jej obszar, ale nadal w tej samej komórce macierzy: zaznaczona jest ta jedna komórka
                const me = ME.singleCellSelection(rr.body, from);
                if (me) cs = me;
              }
              if (!cs) {
                setEdit({ id: rid, target, caret: ME.selectionBetween(from, near) });
                return;
              }
            }
          }
        }
        setEdit({ id: rid, target, caret: cs ?? ME.selectionBetween(from, cur) });
      },
      () => undefined,
    );
  };

  /** Plusik wszedł w obszar pola: przechodzimy do jego edycji. Zwraca true, gdy tak się stało. */
  const enterRegionAtPlus = (x: number, y: number): boolean => {
    const pr = pageRef.current?.getBoundingClientRect();
    if (!pr) return false;
    const z = st.current.zoom;
    const m = st.current.geo.map(x, y);
    const cx = pr.left + m.X * z;
    const cy = pr.top + m.Y * z - 3 * z;
    const els = Array.from(pageRef.current!.querySelectorAll<HTMLElement>('[data-rid]'));
    for (const el of els) {
      const b = el.getBoundingClientRect();
      if (cx < b.left || cx > b.right || cy < b.top || cy > b.bottom) continue;
      const rid = el.dataset.rid!;
      if (el.dataset.region === 'text') beginEdit(rid);
      else openAt(rid, Math.max(cx, b.left + 9), cy);
      return true;
    }
    return false;
  };

  const startMove = (e: React.MouseEvent, rid: string) => {
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    let sel = st.current.selected;
    let toggleOff = false;
    if (!sel.includes(rid)) sel = additive ? [...sel, rid] : [rid];
    else if (additive) {
      sel = sel.filter((x) => x !== rid);
      toggleOff = true;
    }
    finishEdit();
    setPlus(null);
    setSelected(sel);
    if (toggleOff) return;
    const regs = st.current.data.regions.filter((r) => sel.includes(r.id));
    const minX = Math.min(...regs.map((r) => r.x));
    const maxX = Math.max(...regs.map((r) => r.x));
    const minY = Math.min(...regs.map((r) => r.y));
    const maxY = Math.max(...regs.map((r) => r.y));
    const x0 = e.clientX;
    const y0 = e.clientY;
    const l0 = toPage(x0, y0);
    let last = { dx: 0, dy: 0 };
    let moved = false;
    setMoving(true);
    trackMouse(
      (ev) => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        moved = true;
        const l1 = toPage(ev.clientX, ev.clientY);
        const dx = clampN(snap(l1.x - l0.x), -minX, pw - maxX);
        const dy = clampN(snap(l1.y - l0.y), -minY, phT - maxY);
        last = { dx, dy };
        setDrag(last);
      },
      () => {
        setDrag(null);
        setMoving(false);
        if (!moved || (last.dx === 0 && last.dy === 0)) return;
        if (sheet.commit('Przesuń', (d) => d.regions.forEach((r) => sel.includes(r.id) && ((r.x += last.dx), (r.y += last.dy))))) onChange();
      },
    );
  };

  const startBackground = (e: React.MouseEvent) => {
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const base = additive ? st.current.selected : [];
    const x0 = e.clientX;
    const y0 = e.clientY;
    const p0 = toRaw(x0, y0);
    const q0 = toPage(x0, y0, true);
    let moved = false;
    trackMouse(
      (ev) => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        if (!moved) {
          moved = true;
          finishEdit();
          setPlus(null);
        }
        const p1 = toRaw(ev.clientX, ev.clientY);
        const m = { x0: Math.min(p0.x, p1.x), y0: Math.min(p0.y, p1.y), x1: Math.max(p0.x, p1.x), y1: Math.max(p0.y, p1.y) };
        setMarquee(m);
        const hit: string[] = [];
        pageRef.current?.querySelectorAll<HTMLElement>('[data-rid]').forEach((el) => {
          const b = el.getBoundingClientRect();
          const a = toRaw(b.left, b.top);
          const c = toRaw(b.right, b.bottom);
          if (a.x < m.x1 && c.x > m.x0 && a.y < m.y1 && c.y > m.y0) hit.push(el.dataset.rid!);
        });
        setSelected([...new Set([...base, ...hit])]);
      },
      () => {
        setMarquee(null);
        if (moved) return;
        // zwykłe kliknięcie: plusik w najbliższym punkcie siatki
        finishEdit();
        setSelected(additive ? base : []);
        setPlus({ x: clampN(snap(q0.x), 0, pw), y: clampN(snap(q0.y), 0, phT - G) });
      },
    );
  };

  const onPageMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'TEXTAREA') return;
    e.preventDefault();
    focusSheet();
    const regionEl = target.closest<HTMLElement>('[data-rid]');
    if (regionEl) {
      const rid = regionEl.dataset.rid!;
      if (target.closest('[data-content]')) startTextSelect(e, rid);
      else startMove(e, rid);
    } else startBackground(e);
  };

  const setCursorText = (text: string) => {
    const t = document.getElementById(CURSOR_POS_ID);
    if (t) t.textContent = text;
  };
  const onMove = (e: React.MouseEvent) => {
    const r = pageRef.current?.getBoundingClientRect();
    if (!r) return;
    const rx = (e.clientX - r.left) / zoom;
    const ry = (e.clientY - r.top) / zoom;
    const l = geo.inv(rx, ry);
    const inside = rx >= 0 && ry >= 0 && rx <= geo.totalW && ry <= geo.totalH && l.x >= 0 && l.x <= pw && l.y >= 0 && l.y <= phT;
    const mm = (v: number) => (v / MM).toFixed(1).replace('.', ',');
    setCursorText(inside ? `Pozycja: ${mm(l.x)}, ${mm(l.y)} mm` : 'Pozycja: —');
  };

  // ---------------------------------------------------------------------------------------------
  // Klawiatura i schowek
  // ---------------------------------------------------------------------------------------------

  const typeKey = (key: string) => {
    const s = st.current;
    const reg = s.edit && s.data.regions.find((r) => r.id === s.edit!.id);
    if (reg && reg.kind === 'math') run((ed) => ME.typeKey(ed, key));
    else if (!s.edit && s.plus) createAt(s.plus, key);
    focusSheet();
  };

  useImperativeHandle(handleRef, () => ({
    typeKey,
    clip: menuClip,
    focus: focusSheet,
    newText: () => {
      const s = st.current;
      if (s.plus) createText(s.plus);
      focusSheet();
    },
    newMath: () => {
      const s = st.current;
      if (s.plus) createMath(s.plus);
      focusSheet();
    },
    pageCount: () => geometry(st.current.data, 'page', null, st.current.needPages).pages,
    printHtml: () => {
      const inner = pageRef.current?.querySelector<HTMLElement>('[data-inner]');
      if (!inner) return null;
      const c = inner.cloneNode(true) as HTMLElement;
      c.querySelectorAll('.mcaret,.mplus,.mmarq,.mpgsep,.mpaper,.mgridbg,.mxtra').forEach((n) => n.remove());
      // druk zawsze w układzie kartek: pola przenosimy z bieżącego widoku do widoku strony, a obiekty z dodatkowego obszaru pomijamy
      const cur = st.current.geo;
      const pg = geometry(st.current.data, 'page', null, st.current.needPages);
      st.current.data.regions.forEach((r) => {
        const el = c.querySelector<HTMLElement>(`[data-rid="${r.id}"]`);
        if (!el) return;
        if (r.x >= pg.wW - 1e-6) {
          el.remove();
          return;
        }
        const a = cur.map(r.x, r.y);
        const b = pg.map(r.x, r.y);
        el.style.left = `${b.X - 8}px`;
        el.style.top = `${(parseFloat(el.style.top) || 0) + b.Y - a.Y}px`;
        el.style.display = '';
      });
      const heights = new Map<string, number>();
      inner.querySelectorAll<HTMLElement>('[data-rid]').forEach((el) => heights.set(el.dataset.rid!, el.offsetHeight));
      const regs = st.current.data.regions;
      splitAcrossPages(c, pg, (el) => heights.get(el.dataset.rid!) ?? 0, (rid) => Math.max(0, Math.floor((regs.find((x) => x.id === rid)?.y ?? 0) / pg.wH + 1e-9)));
      c.style.width = `${pg.totalW}px`;
      c.style.height = `${pg.totalH}px`;
      c.querySelectorAll('.msel').forEach((n) => n.classList.remove('msel'));
      c.querySelectorAll('.sel,.editing').forEach((n) => n.classList.remove('sel', 'editing'));
      c.querySelectorAll('.mph').forEach((n) => n.remove());
      c.querySelectorAll('textarea').forEach((t) => {
        const d = document.createElement('div');
        d.className = 'mtext';
        d.style.whiteSpace = 'pre';
        d.textContent = (t as HTMLTextAreaElement).value;
        t.replaceWith(d);
      });
      c.style.transform = 'none';
      c.style.backgroundImage = 'none';
      return c.outerHTML;
    },
  }));

  /**
   * Skróty znaków porównania i działań logicznych (jak w Mathcadzie Prime), po kodach klawiszy: Ctrl+= logiczne „równe”,
   * Ctrl+3 ≠, Ctrl+Shift+7 ∧ (Ctrl+&), Ctrl+Shift+2 ∨ (Ctrl+@), Ctrl+Shift+1 ¬ (Ctrl+!); programowanie: Ctrl+Shift+} else, Ctrl+; else if, Ctrl+Shift+? also if, Ctrl+] while, Ctrl+Shift+\" for, Ctrl+Shift+{ break, Ctrl+Shift+: continue, Ctrl+\\ return, Ctrl+[ try. Tylko w edytowanym wzorze (poza nim Ctrl+= nadal powiększa); Ctrl+9 i Ctrl+0 zostają przy powiększaniu.
   */
  const relKey = (e: React.KeyboardEvent): string | null => {
    if (e.altKey) return null;
    const KW = ME.KEY_KW;
    if (!e.shiftKey) return ({ Equal: ME.KEY_EQ, Digit3: '≠', Semicolon: KW.elseif, BracketRight: KW.while, Backslash: KW.return, BracketLeft: KW.try } as Record<string, string>)[e.code] ?? null;
    return ({ Digit7: '∧', Digit2: '∨', Digit1: '¬', BracketRight: KW.else, Slash: KW.alsoif, Quote: KW.for, BracketLeft: KW.break, Semicolon: KW.continue } as Record<string, string>)[e.code] ?? null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // schowek wprost z klawiatury (we wzorze, w polu tekstowym i na zaznaczonych polach), bez zależności od zdarzeń copy/paste okna
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const kind = e.code === 'KeyC' ? 'copy' : e.code === 'KeyX' ? 'cut' : e.code === 'KeyV' ? 'paste' : null;
      if (kind) {
        const s0 = st.current;
        const inText = (e.target as HTMLElement).tagName === 'TEXTAREA';
        if (kind === 'paste') {
          if (s0.edit || s0.plus || s0.selected.length || internalRegions) {
            e.preventDefault();
            menuClip('paste', true);
          }
          return;
        }
        // kopiowanie/wycinanie: tylko gdy jest co kopiować (zaznaczenie, wynik albo zaznaczone pola); inaczej zostaje działanie domyślne
        if (inText || s0.edit || s0.selected.length) {
          const text = doCopy(kind === 'cut');
          if (text !== null) {
            e.preventDefault();
            void navigator.clipboard?.writeText(text).catch(() => undefined);
          }
          return;
        }
      }
    }
    if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
    const s = st.current;
    const k = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    const altGr = e.getModifierState?.('AltGraph');
    const printable = [...k].length === 1 && (!ctrl || altGr) && (!e.altKey || altGr);
    const reg = s.edit ? s.data.regions.find((r) => r.id === s.edit!.id) : undefined;
    const stop = () => {
      e.preventDefault();
    };

    if (s.edit && reg?.kind === 'math') {
      const unit = s.edit.target === 'unit';
      if (s.edit.rc && !unit) {
        const info = resInfo(s.edit.id);
        const ec = s.edit;
        if (info) {
          const arrows: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
          if (arrows[k]) {
            stop();
            rcMove(arrows[k], e.shiftKey);
            return;
          }
          if (ctrl && !altGr) {
            if (k === 'a' || k === 'A') {
              stop();
              const last = info.cells.length - 1;
              setEdit({ ...ec, rc: { cell: last, pos: cellLen(info.cells[last]), anchor: { cell: 0, pos: 0 } } });
            }
            return; // Ctrl+C obsługuje zdarzenie copy
          }
          if (k === 'Home' || k === 'End') {
            stop();
            const cell = ec.rc!.cell;
            const pos = k === 'Home' ? 0 : cellLen(info.cells[cell]);
            const anchor = e.shiftKey ? ec.rc!.anchor ?? { cell, pos: ec.rc!.pos } : null;
            setEdit({ ...ec, rc: { cell, pos, anchor: anchor && anchor.cell === cell && anchor.pos === pos ? null : anchor } });
            return;
          }
          if (k === 'Delete' || k === ' ') {
            stop();
            return;
          }
          if (k === 'Backspace') {
            // Backspace w wyniku usuwa wynik (znak „=”)
            stop();
            run((ed) => {
              ed.caret = ME.caretAtEnd(ed.body, true);
              ME.backspace(ed);
            }, 'Usuń');
            return;
          }
          if (printable) {
            // wpisanie znaku wraca na koniec wzoru
            stop();
            run((ed) => {
              ed.caret = ME.caretAtEnd(ed.body);
              ME.typeKey(ed, k);
            });
            return;
          }
        }
      }
      if (unit && k === 'Backspace' && !ctrl && !(reg.unit && reg.unit.length)) {
        // pusta jednostka: kolejny Backspace usuwa wynik i wraca na koniec działania
        stop();
        const id = reg.id;
        sheet.commit('Usuń', (d) => {
          const x = d.regions.find((q) => q.id === id);
          if (x && x.kind === 'math') {
            x.unit = null;
            x.result = false;
          }
        });
        setEdit({ id, target: 'body', caret: ME.caretAtEnd(reg.body) });
        onChange();
        return;
      }
      if (ctrl && !altGr) {
        if (k === 'a' || k === 'A') {
          stop();
          run(ME.selectAll, 'Zaznacz');
        } else if ((k === 'm' || k === 'M') && !unit) {
          stop();
          run((ed) => ME.typeKey(ed, ME.KEY_MATRIX));
        } else if ((k === 't' || k === 'T') && e.shiftKey && !unit) {
          stop();
          run((ed) => ME.typeKey(ed, ME.KEY_TR));
        } else if (!unit && relKey(e)) {
          stop();
          run((ed) => ME.typeKey(ed, relKey(e)!));
        }
        return;
      }
      switch (k) {
        case 'ArrowLeft':
          stop();
          if (e.shiftKey) run((ed) => ME.extend(ed, -1), 'Kursor');
          else arrow('left');
          return;
        case 'ArrowRight':
          stop();
          if (e.shiftKey) run((ed) => ME.extend(ed, 1), 'Kursor');
          else arrow('right');
          return;
        case 'ArrowUp':
        case 'ArrowDown': {
          stop();
          // w macierzy strzałki góra/dół przechodzą między wierszami; z pierwszego/ostatniego wiersza wychodzimy z pola
          let moved = false;
          if (!unit && e.shiftKey && ME.inMatrix(reg.body, s.edit.caret)) {
            run((ed) => void ME.extendCells(ed, k === 'ArrowDown' ? 'down' : 'up'), 'Kursor');
            return;
          }
          if (!unit && !e.shiftKey && ME.inMatrix(reg.body, s.edit.caret)) run((ed) => void (moved = ME.matVertical(ed, k === 'ArrowDown' ? 1 : -1)), 'Kursor');
          if (!unit && !e.shiftKey && !moved && ME.inProg(reg.body, s.edit.caret)) run((ed) => void (moved = ME.moveVertical(ed, k === 'ArrowDown')), 'Kursor');
          if (!moved) leaveEdit(k === 'ArrowDown' ? 'down' : 'up');
          return;
        }
        case 'Home':
          stop();
          run((ed) => ME.moveHome(ed, e.shiftKey), 'Kursor');
          return;
        case 'End':
          stop();
          run((ed) => ME.moveEnd(ed, e.shiftKey), 'Kursor');
          return;
        case 'Backspace':
          stop();
          if (!unit && reg.body.length === 0 && !reg.result) deleteEmptyRegion(reg.id);
          else run(ME.backspace, 'Usuń');
          return;
        case 'Delete':
          stop();
          run(ME.del, 'Usuń');
          return;
        case 'Enter':
          stop();
          // Shift+Enter w macierzy: nowy wiersz pod bieżącym
          if (e.shiftKey && !unit && ME.inMatrix(reg.body, s.edit.caret)) run((ed) => ME.typeKey(ed, ME.KEY_ROW));
          else if (!unit && ME.inProg(reg.body, s.edit.caret)) run((ed) => ME.typeKey(ed, ME.KEY_LINE));
          else leaveEdit('down');
          return;
        case 'Tab':
          stop();
          leaveEdit('right');
          return;
        case 'Escape':
          stop();
          finishEdit(true);
          return;
        case ' ': {
          stop();
          // Shift+Spacja w macierzy: nowa kolumna z prawej strony bieżącej
          if (e.shiftKey && !unit && ME.inMatrix(reg.body, s.edit.caret)) {
            run((ed) => ME.typeKey(ed, ME.KEY_COL));
            return;
          }
          const ec = s.edit;
          if (!spaceOrigin.current) spaceOrigin.current = JSON.parse(JSON.stringify(ec.caret));
          const origin = spaceOrigin.current;
          let restored = false;
          run(
            (ed) => {
              restored = ME.growSelection(ed, origin);
            },
            'Zaznacz',
            true,
          );
          if (restored) spaceOrigin.current = null;
          return;
        }
      }
      if (printable) {
        stop();
        if (unit && (k === ':' || k === '=')) return;
        const hadResult = !!reg.result;
        run((ed) => ME.typeKey(ed, k));
        if (k === '=' && !unit && !hadResult) jumpUnit.current = reg.id;
      }
      return;
    }

    if (s.edit) {
      if (k === 'Escape') stop(), finishEdit(true);
      return;
    }

    if (s.selected.length) {
      if (k === 'Delete' || k === 'Backspace') {
        stop();
        removeRegions(s.selected, 'Usuń');
        setSelected([]);
        return;
      }
      if (k === 'Enter' && s.selected.length === 1) {
        stop();
        beginEdit(s.selected[0]);
        return;
      }
      if (k === 'Escape') {
        stop();
        setSelected([]);
        return;
      }
      const dir = k === 'ArrowLeft' ? [-1, 0] : k === 'ArrowRight' ? [1, 0] : k === 'ArrowUp' ? [0, -1] : k === 'ArrowDown' ? [0, 1] : null;
      if (dir && !ctrl) {
        stop();
        const ids = s.selected;
        const regs = s.data.regions.filter((r) => ids.includes(r.id));
        const dx = clampN(dir[0] * G, -Math.min(...regs.map((r) => r.x)), pw - Math.max(...regs.map((r) => r.x)));
        const dy = clampN(dir[1] * G, -Math.min(...regs.map((r) => r.y)), phT - Math.max(...regs.map((r) => r.y)));
        if (sheet.commit('Przesuń', (d) => d.regions.forEach((r) => ids.includes(r.id) && ((r.x += dx), (r.y += dy))), 'move')) onChange();
        return;
      }
    }

    if (s.plus) {
      const p = s.plus;
      /** Przesuwa pionowo wszystkie pola leżące niżej niż punkt `from`; `floor` – najwyżej, dokąd mogą dojść. */
      const shiftBelow = (from: { y: number }, dy: number, floor = 0) => {
        if (!dy) return;
        const lim = 1e6; // pola mogą zejść na nową stronę
        if (sheet.commit('Przesuń pola', (d) => d.regions.forEach((r) => {
          if (r.y > from.y) r.y = clampN(r.y + dy, floor, Math.max(lim, r.y));
        }))) onChange();
      };
      const mv = (dx: number, dy: number) => {
        stop();
        const nx = clampN(p.x + dx * G, 0, pw);
        const ny = clampN(p.y + dy * G, 0, phT - G);
        if (!enterRegionAtPlus(nx, ny)) setPlus({ x: nx, y: ny });
      };
      if (k === 'Escape') {
        stop();
        setPlus(null);
      } else if (k === 'ArrowLeft') mv(-1, 0);
      else if (k === 'ArrowRight') mv(1, 0);
      else if (k === 'ArrowUp') mv(0, -1);
      else if (k === 'ArrowDown') mv(0, 1);
      else if (k === 'Enter') {
        // wstawia pusty wiersz: pola pod plusikiem i sam plusik schodzą o jedną kratkę
        stop();
        shiftBelow(p, ROW);
        setPlus({ x: p.x, y: clampN(p.y + ROW, 0, phT) }); // na dole ostatniej strony dokłada nową
      } else if (k === 'Backspace') {
        // plusik i pola pod nim idą w górę o kratkę (nie wyżej niż plusik)
        stop();
        const ny = Math.max(0, p.y - ROW);
        shiftBelow(p, ny - p.y, ny);
        // plusik wchodzi na pole leżące wyżej: przechodzimy do jego edycji
        if (!enterRegionAtPlus(p.x, ny)) setPlus({ x: p.x, y: ny });
      } else if (k === 'Delete') {
        // jak Backspace, ale plusik zostaje na miejscu
        stop();
        shiftBelow(p, -ROW, p.y);
        // jeśli podsunięte pole weszło na plusik, wchodzimy do jego edycji (po odświeżeniu układu)
        setTimeout(() => {
          const cur = st.current;
          if (!cur.edit && cur.plus && cur.plus.x === p.x && cur.plus.y === p.y) enterRegionAtPlus(p.x, p.y);
        }, 40);
      }
      else if (k === 'Tab') mv(5, 0);
      else if (ctrl && !altGr && (k === 'm' || k === 'M')) {
        stop();
        createAt(p, ME.KEY_MATRIX);
      } else if (k === '"' || k === '„' || k === '”') {
        stop();
        createText(p);
      } else if (printable) {
        stop();
        createAt(p, k);
      }
    }
  };

  const mathEditing = (): EditState | null => {
    const s = st.current;
    const reg = s.edit && s.data.regions.find((r) => r.id === s.edit!.id);
    return reg && reg.kind === 'math' ? s.edit : null;
  };

  /** Tekstowy zapis pól (do schowka systemowego): wzory jako tekst, pola tekstowe bez zmian, po jednym w wierszu. */
  const regionsText = (regs: Region[]) =>
    [...regs]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((r) => (r.kind === 'text' ? r.text : ME.nodesToText(r.body) + (r.result ? ' =' : '')))
      .join('\n');

  /** Zapamiętuje pola jako zawartość schowka (z położeniem względnym); zwraca ich tekst. */
  const stashRegions = (regs: Region[]): string => {
    const text = regionsText(regs);
    const minX = Math.min(...regs.map((r) => r.x));
    const minY = Math.min(...regs.map((r) => r.y));
    const copy: Region[] = regs.map((r) => ({ ...JSON.parse(JSON.stringify(r)), x: r.x - minX, y: r.y - minY }));
    internalRegions = { text, regions: copy, w: Math.max(...regs.map((r) => r.x)) - minX };
    return text;
  };

  /** Usuwa pola (wycinanie) i kończy edycję. */
  const cutRegions = (ids: string[]) => {
    setEdit(null);
    removeRegions(ids, 'Wytnij pola');
    setSelected([]);
  };

  /** Wkleja pola: w miejscu plusika, a bez plusika – z przesunięciem o dwie kratki względem pierwowzoru. */
  const pasteRegions = (copy: Region[]) => {
    const s = st.current;
    const minX = Math.min(...copy.map((r) => r.x));
    const minY = Math.min(...copy.map((r) => r.y));
    const maxX = Math.max(...copy.map((r) => r.x));
    let ox: number;
    let oy: number;
    if (s.plus) {
      ox = s.plus.x;
      oy = s.plus.y;
    } else {
      // bez plusika: pod wszystkimi polami, przy lewej krawędzi zawartości
      const all = s.data.regions;
      ox = all.length ? Math.min(...all.map((r) => r.x)) : 0;
      oy = all.length ? Math.max(...all.map((r) => r.y)) + G * 3 : 0;
    }
    ox = clampN(ox, 0, Math.max(0, pw - (maxX - minX)));
    const fresh: Region[] = copy.map((r) => ({
      ...JSON.parse(JSON.stringify(r)),
      id: newId('r'),
      x: Math.round((ox + r.x - minX) / G) * G,
      y: Math.round((oy + r.y - minY) / G) * G,
      body: ME.cloneNodes(r.body ?? []),
      unit: r.unit ? ME.cloneNodes(r.unit) : null,
    }));
    if (sheet.commit('Wklej pola', (d) => d.regions.push(...fresh))) onChange();
    setPlus(null);
    setSelected(fresh.map((r) => r.id));
  };

  /** Kopiuje / wycina: zaznaczenie we wzorze, wynik, a bez edycji – zaznaczone pola. Zwraca tekst do schowka. */
  const doCopy = (cut: boolean): string | null => {
    const s0 = st.current;
    const ec = mathEditing();
    if (!ec) {
      if (s0.edit) {
        // pole tekstowe w edycji: tylko zaznaczony fragment
        const ta = document.activeElement instanceof HTMLTextAreaElement ? document.activeElement : null;
        const reg = s0.data.regions.find((r) => r.id === s0.edit!.id);
        if (!ta || !reg) return null;
        if (ta.selectionStart !== ta.selectionEnd) {
          const t = ta.value.slice(ta.selectionStart, ta.selectionEnd);
          if (cut) {
            const v = ta.value.slice(0, ta.selectionStart) + ta.value.slice(ta.selectionEnd);
            if (sheet.commit('Edycja tekstu', (d) => d.regions.forEach((x) => x.id === reg.id && (x.text = v)), 'txt:' + reg.id)) onChange();
          }
          return t;
        }
        return null; // bez zaznaczenia nic się nie kopiuje
      }
      if (!s0.selected.length) return null;
      const regs = s0.data.regions.filter((r) => s0.selected.includes(r.id));
      if (!regs.length) return null;
      const t = stashRegions(regs);
      if (cut) cutRegions(s0.selected);
      return t;
    }
    const reg = st.current.data.regions.find((r) => r.id === ec.id)!;
    if (ec.rc) {
      const info = resInfo(ec.id);
      const rc = ec.rc;
      if (!info || !rc.anchor) return null;
      let text = '';
      if (rc.anchor.cell === rc.cell) {
        const c = info.cells[rc.cell];
        const lo = Math.min(rc.anchor.pos, rc.pos);
        const hi = Math.max(rc.anchor.pos, rc.pos);
        text = cellText({ glyphs: c.glyphs.slice(lo, hi), unit: hi > c.glyphs.length ? c.unit : undefined });
      } else {
        const ra = Math.floor(rc.anchor.cell / info.cols);
        const rb = Math.floor(rc.cell / info.cols);
        const ca = rc.anchor.cell % info.cols;
        const cb = rc.cell % info.cols;
        const rows: string[] = [];
        for (let r = Math.min(ra, rb); r <= Math.max(ra, rb); r++) {
          const line: string[] = [];
          for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c++) line.push(cellText(info.cells[r * info.cols + c]));
          rows.push(line.join('\t'));
        }
        text = rows.join('\n');
      }
      return text;
    }
    const ed0: Ed = { body: reg.body, result: reg.result, caret: ec.caret };
    if (ec.target !== 'body' || !ME.hasSelection(ed0)) return null;
    const nodes = ME.selectionNodes(ed0);
    const text = ME.nodesToText(nodes);
    internalClip = { text, nodes };
    if (cut) run((ed) => ME.deleteSelection(ed), 'Wytnij');
    return text;
  };

  const onCopyCut = (e: React.ClipboardEvent, cut: boolean) => {
    const text = doCopy(cut);
    if (text === null) return;
    e.clipboardData.setData('text/plain', text);
    if (internalRegions && internalRegions.text === text) {
      try {
        e.clipboardData.setData(REGION_MIME, JSON.stringify(internalRegions.regions));
      } catch {
        /* zostaje wersja wewnętrzna */
      }
    }
    e.preventDefault();
  };

  /** Polecenia z menu Edycja (bez zdarzeń schowka systemowego). */
  const menuClip = (kind: 'copy' | 'cut' | 'paste', keepFocus = false) => {
    if (!keepFocus) focusSheet();
    if (kind !== 'paste') {
      const text = doCopy(kind === 'cut');
      if (text !== null) void navigator.clipboard?.writeText(text).catch(() => undefined);
      return;
    }
    const go = (text: string) => doPaste(text, null);
    const fallback = internalRegions?.text ?? internalClip?.text ?? '';
    if (navigator.clipboard?.readText) navigator.clipboard.readText().then(go, () => go(fallback));
    else go(fallback);
  };

  /** Wkleja: pola (z własnego typu schowka albo z pamięci wewnętrznej), tekst do edytowanego wzoru / pola tekstowego, albo tekst z zewnątrz w miejscu plusika. */
  const doPaste = (rawText: string, regionsJson: string | null) => {
    const ec = mathEditing();
    if (!ec) {
      const s0 = st.current;
      if (s0.edit) {
        // pole tekstowe w edycji: wstawienie w miejsce zaznaczenia
        const ta = document.activeElement instanceof HTMLTextAreaElement ? document.activeElement : null;
        const reg = s0.data.regions.find((r) => r.id === s0.edit!.id);
        if (!ta || !reg || !rawText) return;
        const at = ta.selectionStart + rawText.length;
        const v = ta.value.slice(0, ta.selectionStart) + rawText + ta.value.slice(ta.selectionEnd);
        if (sheet.commit('Edycja tekstu', (d) => d.regions.forEach((x) => x.id === reg.id && (x.text = v)), 'txt:' + reg.id)) onChange();
        requestAnimationFrame(() => ta.setSelectionRange(at, at));
        return;
      }
      let copy: Region[] | null = null;
      try {
        if (regionsJson) copy = JSON.parse(regionsJson) as Region[];
      } catch {
        copy = null;
      }
      if (!copy && internalRegions && internalRegions.text === rawText) copy = internalRegions.regions;
      if (copy && copy.length) {
        pasteRegions(copy);
        return;
      }
      // zwykły tekst z zewnątrz: pole tekstowe w miejscu plusika
      const t = rawText.replace(/[\r\n\t]+/g, ' ').trim();
      const pl = s0.plus;
      if (t && pl) {
        const id = newId('r');
        const reg: Region = { id, kind: 'text', x: pl.x, y: pl.y, body: [], text: t, result: false, unit: null, fontSize: null, precision: null, notation: null, zeros: null };
        if (sheet.commit('Wklej tekst', (d) => void d.regions.push(reg))) onChange();
        setPlus(null);
        setSelected([id]);
      }
      return;
    }
    // edytowany wzór: wklejone pola trafiają do niego jako tekst wzoru
    const text = rawText.replace(/[\r\n\t]+/g, ' ').trim();
    if (!text) return;
    if (internalClip && internalClip.text.replace(/[\r\n\t]+/g, ' ').trim() === text) {
      const nodes = ME.cloneNodes(internalClip.nodes);
      run((ed) => ME.insertNodes(ed, nodes), 'Wklej');
    } else {
      run((ed) => {
        for (const ch of text) ME.typeKey(ed, ch);
      }, 'Wklej');
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (!mathEditing() && st.current.edit) return; // pole tekstowe w edycji: zwykłe wklejanie przeglądarki
    e.preventDefault();
    let json: string | null = null;
    try {
      json = e.clipboardData.getData(REGION_MIME) || null;
    } catch {
      json = null;
    }
    doPaste(e.clipboardData.getData('text/plain'), json);
  };

  // ---------------------------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------------------------
  const fs = data.options.fontSize;
  const gridBg: React.CSSProperties = gridVisible
    ? {
        backgroundImage: 'linear-gradient(to right, rgba(0,0,0,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.12) 1px, transparent 1px)',
        backgroundSize: `${G}px ${G}px`,
        pointerEvents: 'none',
      }
    : { pointerEvents: 'none' };
  const rowH = rowHeight(fs);
  const editId = edit?.id;

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      data-testid="sheet-scroll"
      onScroll={(e) => onScroll({ left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop })}
      onMouseMove={onMove}
      onMouseLeave={() => setCursorText('Pozycja: —')}
      onKeyDown={onKeyDown}
      onCopy={(e) => onCopyCut(e, false)}
      onCut={(e) => onCopyCut(e, true)}
      onPaste={onPaste}
      className={`flex-1 min-w-0 min-h-0 overflow-auto bg-[color:var(--h-2a2a2a,#2a2a2a)] outline-none${moving ? ' mdragging' : ''}`}
    >
      <input
        ref={kbdRef}
        data-testid="kbd-proxy"
        aria-hidden="true"
        tabIndex={-1}
        type="text"
        inputMode="text"
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="enter"
        defaultValue="​"
        style={{ position: 'fixed', left: 0, bottom: 0, width: 1, height: 1, opacity: 0, fontSize: 16, border: 0, padding: 0, pointerEvents: 'none' }}
        onBeforeInput={(e) => {
          const t = (e.nativeEvent as InputEvent).inputType;
          if (t === 'deleteContentBackward') {
            e.preventDefault();
            kbdKey('Backspace');
          } else if (t === 'deleteContentForward') {
            e.preventDefault();
            kbdKey('Delete');
          }
        }}
        onInput={(e) => {
          const el = e.currentTarget;
          if ((e.nativeEvent as InputEvent).isComposing) return;
          const v = el.value.replace(/\u200b/g, '');
          el.value = '\u200b';
          kbdFeed([...v].map((ch) => (ch === '\n' ? 'Enter' : ch)));
        }}
        onCompositionEnd={(e) => {
          const el = e.currentTarget;
          const v = el.value.replace(/\u200b/g, '');
          el.value = '\u200b';
          kbdFeed([...v]);
        }}
      />
      {/* rozmiar przewijanej zawartości = strona w bieżącym powiększeniu + marginesy; wyśrodkowana, gdy mieści się w oknie */}
      <div className="min-w-full w-fit flex justify-center" style={{ padding: SHEET_PAD }}>
        <div
          ref={pageRef}
          data-testid="sheet-page"
          data-view={view}
          onMouseDown={onPageMouseDown}
          className="relative shrink-0"
          style={{ width: geo.totalW * zoom, height: geo.totalH * zoom, cursor: 'crosshair' }}
        >
          <div
            data-inner
            className="absolute left-0 top-0 origin-top-left text-black"
            style={{ width: geo.totalW, height: geo.totalH, transform: `scale(${zoom})`, fontSize: fs }}
          >
            {view === 'page' ? (
              Array.from({ length: pages }, (_, k) => (
                <div key={`pp${k}`}>
                  <div
                    className="mpaper"
                    style={{ position: 'absolute', left: 0, top: k * geo.pitch, width: geo.pageW, height: geo.pageH, background: '#fff', boxShadow: '0 2px 12px rgba(0,0,0,0.55)' }}
                  />
                  <div className="mgridbg" style={{ position: 'absolute', left: geo.ml, top: k * geo.pitch + geo.mt, width: geo.wW, height: geo.wH, ...gridBg }} />
                </div>
              ))
            ) : (
              <>
                <div className="mpaper" style={{ position: 'absolute', left: 0, top: 0, width: geo.totalW, height: geo.totalH, background: '#fff', boxShadow: '0 2px 12px rgba(0,0,0,0.55)' }} />
                <div className="mxtra" style={{ position: 'absolute', left: geo.wW, top: 0, width: geo.xMax - geo.wW, height: geo.totalH, background: 'rgba(30,90,200,0.06)', borderLeft: '2px dashed #8a8f98', pointerEvents: 'none' }}>
                  <span style={{ position: 'absolute', left: 8, top: 3, font: '11px Segoe UI, Arial, sans-serif', color: '#8a8f98' }}>Obszar „na marginesie” (nie jest drukowany)</span>
                </div>
                <div className="mgridbg" style={{ position: 'absolute', left: 0, top: 0, width: geo.totalW, height: geo.totalH, ...gridBg }} />
                {Array.from({ length: pages - 1 }, (_, k) => (
                  <div
                    key={`pg${k}`}
                    className="mpgsep"
                    style={{ position: 'absolute', left: 0, top: (k + 1) * geo.wH, width: geo.wW, borderTop: '2px dashed #8a8f98', pointerEvents: 'none', zIndex: 1 }}
                  >
                    <span style={{ position: 'absolute', right: 6, top: 3, font: '11px Segoe UI, Arial, sans-serif', color: '#8a8f98' }}>Strona {k + 2}</span>
                  </div>
                ))}
              </>
            )}
            {data.regions.map((r) => {
              const isSel = selected.includes(r.id);
              const dx = drag && isSel ? drag.dx : 0;
              const dy = drag && isSel ? drag.dy : 0;
              const editing = editId === r.id;
              const cls = `mreg${r.kind === 'text' ? ' text' : ''}${isSel ? ' sel' : ''}${editing ? ' editing' : ''}`;
              const style: React.CSSProperties = {
                left: geo.map(r.x + dx, r.y + dy).X - 8,
                ...(r.fontSize ? { fontSize: r.fontSize } : {}),
                // poza obszarem pisania (dodatkowy obszar szkicu) pole jest w widoku strony niewidoczne, ale nadal się liczy
                ...(view === 'page' && r.x >= geo.wW - 1e-6 ? { display: 'none' } : {}),
              };
              if (r.kind === 'text') {
                const lines = r.text.split('\n');
                return (
                  <div key={r.id} data-rid={r.id} data-region="text" className={cls} style={style}>
                    <textarea
                      className="mtext"
                      value={r.text}
                      rows={lines.length}
                      cols={Math.max(2, ...lines.map((l) => l.length + 1))}
                      spellCheck={false}
                      onFocus={() => editId !== r.id && beginEdit(r.id)}
                      onBlur={(e) => {
                        // przejście do pól paska opcji (np. rozmiar czcionki) nie kończy edycji
                        if ((e.relatedTarget as HTMLElement | null)?.closest?.('[data-testid=options-bar]')) return;
                        // pole zostaje zaznaczone (m.in. dla Edycja > Kopiuj/Wytnij wybranych z menu)
                        if (st.current.edit?.id === r.id) finishEdit(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          leaveEdit('right');
                          focusSheet();
                        } else if (e.key === 'Backspace' && r.text === '') {
                          e.preventDefault();
                          deleteEmptyRegion(r.id);
                          focusSheet();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          finishEdit(true);
                          focusSheet();
                        }
                      }}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (sheet.commit('Edycja tekstu', (d) => d.regions.forEach((x) => x.id === r.id && (x.text = v)), 'txt:' + r.id)) onChange();
                      }}
                    />
                  </div>
                );
              }
              const ev = evalFor(r.id);
              const res = r.result ? ev?.res : undefined;
              // rzeczywisty (bieżący) wynik pola – także wtedy, gdy w trakcie edycji pokazujemy ostatni poprawny
              const live = editing ? evals.get(r.id)?.res : ev?.res;
              // w trakcie edycji nowo wpisane nazwy są zmiennymi; jednostką stają się dopiero po zatwierdzeniu pola
              let kinds = ev?.kinds;
              let hush = false;
              if (editing && edit?.target === 'body') {
                const known = new Set<string>();
                frozen.current.get(r.id)?.kinds.forEach((k, id) => k === 'unit' && known.add(id));
                const liveKinds = evals.get(r.id)?.kinds;
                if (liveKinds) {
                  kinds = new Map(liveKinds);
                  liveKinds.forEach((k, id) => {
                    if (k === 'unit' && !known.has(id)) {
                      kinds!.set(id, 'var');
                      hush = true;
                    }
                  });
                }
              }
              const errIds = !hush && live?.error && live.errIds?.length ? new Set(live.errIds) : undefined;
              const errMsg = !hush && editing && live?.error ? live.error : undefined;
              const editUnit = editing && edit?.target === 'unit';
              let unit: UnitView | undefined;
              if (res && editUnit && edit) unit = { nodes: r.unit ?? [], kinds: live?.unitKinds ?? res.unitKinds, caret: ME.fixCaret(r.unit ?? [], edit.caret) };
              else if (res?.unitNodes) unit = { nodes: res.unitNodes, kinds: res.unitKinds, caret: null };
              const rc = editing && edit && edit.target === 'body' && res ? edit.rc : null;
              const bodyCaret = editing && edit && edit.target === 'body' && !rc ? ME.fixCaret(r.body, edit.caret) : null;
              return (
                <div key={r.id} data-rid={r.id} data-region="math" className={cls} style={style}>
                  <MathBody body={r.body} kinds={kinds} caret={bodyCaret} result={res} unit={unit} rc={rc} errIds={errIds} errMsg={errMsg} />
                </div>
              );
            })}
            {plus && <div className="mplus" style={{ left: geo.map(plus.x, plus.y).X, top: geo.map(plus.x, plus.y).Y }} data-testid="plus" />}
            {marquee && <div className="mmarq" style={{ left: marquee.x0, top: marquee.y0, width: marquee.x1 - marquee.x0, height: marquee.y1 - marquee.y0 }} />}
          </div>
        </div>
      </div>
    </div>
  );
});
