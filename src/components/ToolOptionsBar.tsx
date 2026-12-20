/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ScrubField } from './ScrubField.tsx';
import { NOTATION_LIST } from '../core/Worksheet.ts';
import type { Notation, SheetOptions } from '../core/Worksheet.ts';
import { KEY_BRK } from '../core/MathEdit.ts';

interface Props {
  options: SheetOptions;
  /** Zmiana opcji arkusza (jeden krok historii o podanej nazwie) */
  onChange: (patch: Partial<SheetOptions>, label: string) => void;
  /** Ustawienia dotyczą edytowanego pola (a nie domyślnych ustawień arkusza) */
  scopeField?: boolean;
  /** ile pól (edytowane / zaznaczone) obejmują ustawienia */
  scopeCount?: number;
  /** Edytowane pole ma własne formatowanie, które można cofnąć do domyślnego */
  canReset?: boolean;
  onReset?: () => void;
  /** Wstawia znak/działanie do edytowanego wzoru (albo zakłada pole w miejscu plusika) */
  onInsert: (key: string) => void;
  /** Zakłada pole tekstowe w miejscu plusika */
  onText: () => void;
  /** Wartość w pasku zatwierdzona klawiszem Enter: fokus wraca do arkusza */
  onDone?: () => void;
}

const LABEL = 'text-[11px] text-[color:var(--h-9a9a9a,#9a9a9a)] whitespace-nowrap flex-shrink-0';
const BTN =
  'h-6 min-w-[28px] px-1.5 flex-shrink-0 rounded border border-[color:var(--h-3c3c3c,#3c3c3c)] bg-[color:var(--h-353535,#353535)] hover:bg-[color:var(--h-454545,#454545)] active:bg-[color:var(--h-505050,#505050)] text-[13px] leading-none flex items-center justify-center';

const NOTATION_LABEL: Record<Notation, string> = { general: 'Ogólny', decimal: 'Dziesiętny', scientific: 'Naukowy', engineering: 'Inżynierski', percent: 'Procentowy' };

const TOOLS: { key: string; label: React.ReactNode; title: string }[] = [
  { key: '+', label: '+', title: 'Dodawanie (+)' },
  { key: '-', label: '−', title: 'Odejmowanie (−)' },
  { key: '*', label: '·', title: 'Mnożenie (*)' },
  { key: '/', label: '÷', title: 'Dzielenie – ułamek (/)' },
  { key: '^', label: <span>x<sup className="text-[9px]">n</sup></span>, title: 'Potęga (^)' },
  { key: '\\', label: '√', title: 'Pierwiastek (\\)' },
  { key: '(', label: '( )', title: 'Nawias (()' },
  { key: ':', label: ':=', title: 'Definicja zmiennej (:)' },
  { key: '=', label: '=', title: 'Pokaż wynik (=)' },
  { key: KEY_BRK['+'], label: '+↲', title: 'Złamanie wiersza przy dodawaniu (Equation Break)' },
  { key: KEY_BRK['-'], label: '−↲', title: 'Złamanie wiersza przy odejmowaniu (Equation Break)' },
  { key: KEY_BRK['*'], label: '·↲', title: 'Złamanie wiersza przy mnożeniu (Equation Break)' },
  { key: KEY_BRK['/'], label: '÷↲', title: 'Złamanie wiersza przy dzieleniu (Equation Break)' },
];

/**
 * Pasek opcji pod menu: elementy matematyczne wstawiane do wzoru oraz ustawienia arkusza (dokładność, czcionka).
 * Przyciski nie zabierają fokusu z arkusza, więc można je mieszać z pisaniem z klawiatury.
 */
export const ToolOptionsBar: React.FC<Props> = ({ options, onChange, onInsert, onText, scopeField, scopeCount, canReset, onReset, onDone }) => (
  <div data-testid="options-bar" className="h-9 bg-[color:var(--h-2b2b2b,#2b2b2b)] select-none flex items-center px-3 text-xs text-[color:var(--h-dddddd,#dddddd)] border-b border-[color:var(--h-1c1c1c,#1c1c1c)] gap-1.5 overflow-x-auto scrollbar-none flex-nowrap" onMouseDown={(e) => (e.target as HTMLElement).closest('input,textarea,select') || e.preventDefault()}>
    {TOOLS.map((t) => (
      <button key={t.key} type="button" data-testid={`tool-${t.key}`} title={t.title} className={BTN} onClick={() => onInsert(t.key)}>
        {t.label}
      </button>
    ))}
    <button type="button" data-testid="tool-text" title='Pole tekstowe (")' className={BTN} onClick={onText}>
      Aa
    </button>

    <span className="w-px h-5 bg-[color:var(--h-3c3c3c,#3c3c3c)] mx-2 flex-shrink-0" />
    <span className={LABEL}>Miejsca dziesiętne</span>
    <ScrubField testId="opt-precision" value={options.precision} min={0} max={15} step={1} width={110} title="Liczba miejsc dziesiętnych w wynikach" onEnter={onDone} onChange={(v) => onChange({ precision: v }, 'Dokładność wyników')} />

    <select
      data-testid="opt-notation"
      title="Sposób zapisu liczb w wynikach"
      value={options.notation}
      onChange={(e) => {
        onChange({ notation: e.target.value as Notation }, 'Zapis liczb');
        onDone?.();
      }}
      className="h-6 ml-1 flex-shrink-0 rounded border border-[color:var(--h-3c3c3c,#3c3c3c)] bg-[color:var(--h-353535,#353535)] text-[12px] px-1"
    >
      {NOTATION_LIST.map((n) => (
        <option key={n} value={n}>
          {NOTATION_LABEL[n]}
        </option>
      ))}
    </select>
    <button
      type="button"
      data-testid="opt-zeros"
      aria-pressed={options.zeros}
      title="Pokaż końcowe zera (1.500 zamiast 1.5)"
      className={`${BTN} ml-1 ${options.zeros ? 'ring-1 ring-[#6fa8ff] text-[#6fa8ff]' : ''}`}
      onClick={() => onChange({ zeros: !options.zeros }, 'Końcowe zera')}
    >
      0.0<span className="text-[10px] ml-0.5">0</span>
    </button>

    <span className={`${LABEL} ml-2`}>Czcionka</span>
    <ScrubField testId="opt-font" value={options.fontSize} min={8} max={48} step={1} suffix=" px" width={110} title="Rozmiar czcionki w regionach arkusza" onEnter={onDone} onChange={(v) => onChange({ fontSize: v }, 'Rozmiar czcionki')} />
    <span data-testid="opt-scope" className="ml-2 text-[11px] flex-shrink-0 whitespace-nowrap" style={{ color: scopeField ? '#6fa8ff' : '#9a9a9a' }}>
      {scopeField ? ((scopeCount ?? 1) > 1 ? `dla zaznaczonych pól (${scopeCount})` : 'dla wybranego pola') : 'ustawienia domyślne'}
    </span>
    {canReset && (
      <button type="button" data-testid="opt-reset" title="Przywróć domyślne formatowanie tego pola" className={BTN} onClick={onReset}>
        ↺
      </button>
    )}
  </div>
);
