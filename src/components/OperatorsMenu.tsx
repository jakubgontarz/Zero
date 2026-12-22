/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brackets, ChevronDown, Code2, Radical } from 'lucide-react';
import { KEY_BRK, KEY_EQ, KEY_KW, KEY_MATRIX, KEY_PROG, KEY_TR } from '../core/MathEdit.ts';

/**
 * Menu „Operatory” (jak w Mathcad Prime): wszystkie znaki działań w jednym rozwijanym panelu z kategoriami.
 * Pozycja z `keys` wstawia do wzoru kolejno podane klawisze (`typeKey`); pozycja bez `keys` to działanie,
 * którego program jeszcze nie ma – przycisk jest wyszarzony i nic nie robi.
 */
interface Item {
  /** klawisze wysyłane do edytora; brak = działanie jeszcze niedostępne */
  keys?: string[];
  label: React.ReactNode;
  title: string;
  /** identyfikator do `data-testid` (domyślnie pierwszy klawisz) */
  id?: string;
}
interface Group {
  name: string;
  items: Item[];
}

/** Ułamek z dwóch napisów (d/dx, ∂/∂x). */
const Stack: React.FC<{ a: React.ReactNode; b: React.ReactNode }> = ({ a, b }) => (
  <span className="inline-flex flex-col items-center leading-[1.05] text-[11px]">
    <span className="px-0.5">{a}</span>
    <span className="px-0.5 border-t border-current">{b}</span>
  </span>
);
const It: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="italic">{children}</span>;
/** Litera z kreską/strzałką nad nią. */
const Over: React.FC<{ children: React.ReactNode; mark: string }> = ({ children, mark }) => (
  <span className="relative inline-block italic">
    {children}
    <span className="absolute -top-[7px] left-0 right-0 text-center text-[9px] not-italic leading-none">{mark}</span>
  </span>
);

const NA = ' (jeszcze bez działania)';

export const OPERATOR_GROUPS: Group[] = [
  {
    name: 'Algebra',
    items: [
      { keys: ['+'], label: '+', title: 'Dodawanie (+)' },
      { keys: ['-'], label: '−', title: 'Odejmowanie (−)' },
      { keys: ['*'], label: '·', title: 'Mnożenie (*)' },
      { label: '÷', title: 'Dzielenie w linii (÷)' + NA, id: 'div' },
      { keys: ['/'], label: '/', title: 'Dzielenie – ułamek (/)' },
      { keys: ['^'], label: <span>x<sup className="text-[9px]">y</sup></span>, title: 'Potęga (^)' },
      { keys: ['\\'], label: <span>√<It>x</It></span>, title: 'Pierwiastek (\\)' },
      { keys: ['|'], label: <span>|<It>x</It>|</span>, title: 'Wartość bezwzględna / wyznacznik (|)' },
      { keys: ['!'], label: <span><It>x</It>!</span>, title: 'Silnia (!)' },
      { label: '%', title: 'Procent' + NA, id: 'percent' },
      { keys: ['('], label: '( )', title: 'Nawias (()' },
      { keys: [','], label: ',', title: 'Przecinek – lista argumentów (,)' },
    ],
  },
  {
    name: 'Złamanie wiersza',
    items: [
      { keys: [KEY_BRK['+']], label: '+↲', title: 'Złamanie wiersza przy dodawaniu (Equation Break)' },
      { keys: [KEY_BRK['-']], label: '−↲', title: 'Złamanie wiersza przy odejmowaniu (Equation Break)' },
      { keys: [KEY_BRK['*']], label: '·↲', title: 'Złamanie wiersza przy mnożeniu (Equation Break)' },
      { keys: [KEY_BRK['/']], label: '÷↲', title: 'Złamanie wiersza przy dzieleniu (Equation Break)' },
    ],
  },
  {
    name: 'Rachunek różniczkowy',
    items: [
      { label: '⊛', title: 'Operator rachunku różniczkowego' + NA, id: 'calc-1' },
      { label: '∗', title: 'Operator rachunku różniczkowego' + NA, id: 'calc-2' },
      { label: <Stack a={<b>d</b>} b={<b>dx</b>} />, title: 'Pochodna' + NA, id: 'deriv' },
      { label: <span>∫<It>dx</It></span>, title: 'Całka nieoznaczona' + NA, id: 'int' },
      { label: <b className="italic">lim</b>, title: 'Granica' + NA, id: 'lim' },
      { label: '=', title: 'Operator rachunku różniczkowego' + NA, id: 'calc-3' },
      { label: <Stack a={<b>∂</b>} b={<b>∂x</b>} />, title: 'Pochodna cząstkowa' + NA, id: 'pderiv' },
      { label: <b><It>x</It>′</b>, title: 'Pochodna (prim)' + NA, id: 'prime' },
      { label: <b className="text-[15px]">Π</b>, title: 'Iloczyn' + NA, id: 'prod' },
      { label: <b className="text-[15px]">Σ</b>, title: 'Suma' + NA, id: 'sum' },
    ],
  },
  {
    name: 'Porównania',
    items: [
      { label: '∈', title: 'Należy do' + NA, id: 'in' },
      { keys: [KEY_EQ], label: <b>=</b>, title: 'Logiczne „równe” – gruby znak = (Ctrl+=)' },
      { label: '⊕', title: 'Alternatywa wykluczająca (XOR)' + NA, id: 'xor' },
      { keys: ['>'], label: '>', title: 'Większe niż (>)' },
      { keys: ['≥'], label: '≥', title: 'Większe lub równe (>, potem =)' },
      { keys: ['<'], label: '<', title: 'Mniejsze niż (<)' },
      { keys: ['≤'], label: '≤', title: 'Mniejsze lub równe (<, potem =)' },
      { keys: ['∧'], label: '∧', title: 'Logiczne „i” (Ctrl+Shift+7)' },
      { keys: ['¬'], label: '¬', title: 'Negacja (Ctrl+Shift+1)' },
      { keys: ['∨'], label: '∨', title: 'Logiczne „lub” (Ctrl+Shift+2)' },
      { keys: ['≠'], label: '≠', title: 'Różne (Ctrl+3)' },
    ],
  },
  {
    name: 'Definicje i obliczenia',
    items: [
      { keys: [':'], label: ':=', title: 'Definicja zmiennej (:)' },
      { keys: ['='], label: '=', title: 'Pokaż wynik (=)' },
      { label: '≡', title: 'Definicja globalna' + NA, id: 'global' },
      { label: '→', title: 'Obliczenia symboliczne' + NA, id: 'symbolic' },
    ],
  },
  {
    name: 'Inżynieria',
    items: [
      { label: <Over mark="‾">z</Over>, title: 'Sprzężenie zespolone' + NA, id: 'conj' },
      { label: '°', title: 'Stopień' + NA, id: 'deg' },
      { label: '∠', title: 'Kąt (postać biegunowa)' + NA, id: 'angle' },
      { label: '∘', title: 'Operator inżynierski' + NA, id: 'eng' },
    ],
  },
  {
    name: 'Wektory i macierze',
    items: [
      { label: '×', title: 'Iloczyn wektorowy' + NA, id: 'cross' },
      { label: '‖x‖', title: 'Norma wektora' + NA, id: 'norm' },
      { keys: [KEY_MATRIX], label: <Brackets size={15} />, title: 'Macierz / wektor (Ctrl+M)' },
      { label: <span>M<sup className="text-[9px]">⟨n⟩</sup></span>, title: 'Kolumna macierzy' + NA, id: 'mcol' },
      { keys: ['['], label: <span>M<sub className="text-[9px]">n</sub></span>, title: 'Indeks macierzy ([)' },
      { label: <Over mark="↻">M</Over>, title: 'Operator macierzowy' + NA, id: 'mop' },
      { keys: [KEY_TR], label: <span>M<sup className="text-[9px]">T</sup></span>, title: 'Transpozycja (Ctrl+Shift+T)' },
      { keys: ['..'], label: '1‥n', title: 'Zakres liczb całkowitych (..)', id: 'range' },
      { keys: [','], label: '1,3‥n', title: 'Ciąg z krokiem (,)', id: 'seq' },
      { label: <Over mark="→">v</Over>, title: 'Wektoryzacja' + NA, id: 'vec' },
    ],
  },
];

const KB = (c: React.ReactNode) => <b className="font-[Segoe_UI,Arial,sans-serif] text-[12px]">{c}</b>;
/** Menu „Programming” (jak w Mathcad Prime): operatory programowania. Wszystkie są operatorami edytora (zaznaczalne, zamieniane klawiszem, kasowane). */
export const PROGRAMMING_GROUPS: Group[] = [
  {
    name: 'Programowanie',
    items: [
      { keys: [KEY_PROG], label: '‖', title: 'Dodaj linię / program (]; Enter dodaje linię w programie)', id: 'prog' },
      { keys: ['{'], label: '←', title: 'Przypisanie lokalne ({)', id: 'prog-assign' },
      { keys: [KEY_KW.if], label: KB('if'), title: 'if – warunek (})', id: 'prog-if' },
      { keys: [KEY_KW.else], label: KB('else'), title: 'else – w przeciwnym razie (Ctrl+Shift+})', id: 'prog-else' },
      { keys: [KEY_KW.elseif], label: KB('else if'), title: 'else if – kolejny warunek (Ctrl+;)', id: 'prog-elseif' },
      { keys: [KEY_KW.alsoif], label: KB('also if'), title: 'also if – warunek niezależny od poprzednich (Ctrl+Shift+?)', id: 'prog-alsoif' },
      { keys: [KEY_KW.while], label: KB('while'), title: 'while – pętla z warunkiem (Ctrl+])', id: 'prog-while' },
      { keys: [KEY_KW.for], label: KB('for'), title: 'for – pętla po zakresie lub wektorze (Ctrl+Shift+")', id: 'prog-for' },
      { keys: [KEY_KW.break], label: KB('break'), title: 'break – przerwij pętlę (Ctrl+Shift+{)', id: 'prog-break' },
      { keys: [KEY_KW.continue], label: KB('continue'), title: 'continue – następny obieg pętli (Ctrl+Shift+:)', id: 'prog-continue' },
      { keys: [KEY_KW.return], label: KB('return'), title: 'return – zwróć wartość (Ctrl+\\)', id: 'prog-return' },
      { keys: [KEY_KW.try], label: KB('try'), title: 'try – obsługa błędów (Ctrl+[)', id: 'prog-try' },
      { keys: [KEY_KW.onerror], label: KB('on error'), title: 'on error – gdy w try wystąpi błąd', id: 'prog-onerror' },
    ],
  },
];

const ITEM =
  'h-7 min-w-[44px] px-1.5 rounded flex items-center justify-center text-[14px] leading-none border border-transparent text-[color:var(--h-eeeeee,#eeeeee)] font-[LM_Math,Latin_Modern_Math,Cambria_Math,serif]';

interface Props {
  /** wstawia klawisz do edytowanego wzoru (albo zakłada pole w miejscu plusika) */
  onInsert: (key: string) => void;
  btnClass: string;
  /** grupy pozycji (domyślnie operatory), identyfikator do `data-testid` i opis przycisku */
  groups?: Group[];
  id?: string;
  label?: string;
  hint?: string;
  cols?: number;
}

export const OperatorsMenu: React.FC<Props> = ({ onInsert, btnClass, groups = OPERATOR_GROUPS, id = 'operators', label = 'Operatory', hint = 'Operatory – znaki działań, porównań i struktur', cols = 5 }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    setPos({ left: Math.max(4, Math.min(r.left, window.innerWidth - 292)), top: r.bottom + 2, maxH: Math.max(160, window.innerHeight - r.bottom - 10) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || btn.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const onScroll = (e: Event) => {
      if (panel.current && e.target instanceof Node && panel.current.contains(e.target)) return;
      close();
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [open]);

  const pick = (it: Item) => {
    if (!it.keys) return;
    close();
    it.keys.forEach(onInsert);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        data-testid={`tool-${id}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={hint}
        className={`${btnClass} gap-1 !px-2 ${open ? '!border-[color:var(--h-007acc,#007acc)]' : ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        {id === 'operators' ? <Radical size={14} /> : <Code2 size={14} />}
        <span className="text-[12px]">{label}</span>
        <ChevronDown size={11} className="opacity-70" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panel}
            data-testid={`${id}-panel`}
            role="menu"
            onMouseDown={(e) => e.preventDefault()}
            className="fixed overflow-y-auto rounded border border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-1e1e1e,#1e1e1e)] shadow-[0_6px_18px_rgba(0,0,0,0.45)] text-xs"
            style={{ left: pos.left, top: pos.top, maxHeight: pos.maxH, width: 284, zIndex: 2147483000 }}
          >
            {groups.map((g) => (
              <div key={g.name} data-testid={`${id}-group-${g.name}`}>
                <div className="px-2 py-1 text-[11px] font-semibold text-[color:var(--h-9a9a9a,#9a9a9a)] bg-[color:var(--h-2b2b2b,#2b2b2b)]">{g.name}</div>
                <div className="grid gap-0.5 p-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                  {g.items.map((it, i) => (
                    <button
                      key={i}
                      type="button"
                      role="menuitem"
                      data-testid={`tool-${it.id ?? it.keys?.[0]}`}
                      aria-disabled={!it.keys}
                      title={it.title}
                      onClick={() => pick(it)}
                      className={`${ITEM} ${it.keys ? 'hover:bg-[color:var(--h-094771,#094771)] hover:border-[color:var(--h-007acc,#007acc)] cursor-pointer' : 'opacity-40 cursor-default'}`}
                    >
                      {it.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
};
