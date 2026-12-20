/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ScrubField } from './ScrubField.tsx';
import { ZoomIn, ZoomOut, Maximize, Grid3x3, FileText, PencilRuler } from 'lucide-react';

/** Identyfikator elementu ze współrzędnymi kursora: arkusz zapisuje do niego bezpośrednio (bez renderowania całej aplikacji). */
export const CURSOR_POS_ID = 'status-bar-cursor-pos';

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;

interface StatusBarProps {
  /** Podpowiedź w formie „Nazwa: opis”; część przed pierwszym „: ” jest wyróżniona. */
  statusText: string;
  /** Krótka informacja o arkuszu po lewej (np. liczba regionów) */
  info: string;
  zoom: number;
  onZoom: (z: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onActualSize: () => void;
  onFitWidth: () => void;
  gridVisible: boolean;
  onToggleGrid: () => void;
  view: 'page' | 'draft';
  onView: (v: 'page' | 'draft') => void;
  /** Brak aktywnego arkusza: przyciski dotyczące arkusza są nieaktywne */
  disabled?: boolean;
}

/** Wygląd jak przyciski w pasku opcji: ramka, a włączony przełącznik w kolorze akcentu. */
const BTN_BASE = 'h-5 w-6 flex items-center justify-center rounded border cursor-pointer flex-shrink-0 transition-colors disabled:opacity-40 disabled:cursor-default';
const BTN_OFF =
  'bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]';
const BTN_ON = 'bg-[color:var(--h-094771,#094771)] border-[color:var(--h-007acc,#007acc)] text-white';

/** Bez przejmowania fokusu, żeby edytowane pole zachowało kursor. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export const StatusBar: React.FC<StatusBarProps> = ({ statusText, info, zoom, onZoom, onZoomIn, onZoomOut, onActualSize, onFitWidth, gridVisible, onToggleGrid, view, onView, disabled = false }) => {
  const action = (title: string, onClick: () => void, icon: React.ReactNode, testId: string) => (
    <button type="button" disabled={disabled} data-testid={testId} title={title} onMouseDown={keepFocus} onClick={onClick} className={`${BTN_BASE} ${BTN_OFF}`}>
      {icon}
    </button>
  );

  // Podpowiedź: nazwa (z klawiszem) wyróżniona, dalej opis
  const sep = statusText.indexOf(': ');
  const hintTitle = sep > 0 ? statusText.slice(0, sep) : '';
  const hintBody = sep > 0 ? statusText.slice(sep + 2) : statusText;

  return (
    <div data-testid="status-bar" className="h-7 bg-[color:var(--h-1e1e1e,#1e1e1e)] text-[color:var(--h-cccccc,#cccccc)] border-t border-[color:var(--h-111111,#111111)] select-none flex items-center gap-3 px-3 text-[11px] font-normal z-20 shadow-md">
      {/* Lewa sekcja: informacja o arkuszu */}
      <span data-testid="status-info" className="opacity-90 whitespace-nowrap">
        {info}
      </span>

      {/* Powiększenie: przyciski i suwak */}
      <div className="flex items-center gap-1 whitespace-nowrap" title="Powiększenie">
        {action('Pomniejsz (Ctrl+−)', onZoomOut, <ZoomOut size={12} />, 'status-zoom-out')}
        <ScrubField
          testId="status-zoom"
          value={Math.round(zoom * 100)}
          min={Math.round(ZOOM_MIN * 100)}
          max={Math.round(ZOOM_MAX * 100)}
          step={1}
          logScale
          suffix="%"
          width={110}
          disabled={disabled}
          title="Powiększenie (przeciągnij, użyj kółka albo wpisz wartość)"
          onChange={(v) => onZoom(v / 100)}
        />
        {action('Powiększ (Ctrl++)', onZoomIn, <ZoomIn size={12} />, 'status-zoom-in')}
        {action('Rozmiar rzeczywisty 100% (Ctrl+0)', onActualSize, <span className="text-[10px] leading-none">1:1</span>, 'status-zoom-actual')}
        {action('Dopasuj szerokość do okna (Ctrl+9)', onFitWidth, <Maximize size={12} />, 'status-zoom-fit')}
      </div>

      {/* Podpowiedź */}
      <div id="status-bar-hint" data-testid="status-hint" className="flex-1 min-w-0 truncate text-[color:var(--h-9a9a9a,#9a9a9a)]" title={statusText || undefined}>
        {hintTitle && <span className="font-semibold text-[color:var(--h-cccccc,#cccccc)]">{hintTitle}: </span>}
        {hintBody}
      </div>

      {/* Przełączniki widoku */}
      <div className="flex items-center gap-1 whitespace-nowrap">
        <button
          type="button"
          role="radio"
          aria-checked={view === 'page'}
          disabled={disabled}
          data-testid="status-view-page"
          title="Widok strony: kartki z marginesami"
          onMouseDown={keepFocus}
          onClick={() => onView('page')}
          className={`${BTN_BASE} ${view === 'page' ? BTN_ON : BTN_OFF}`}
        >
          <FileText size={12} />
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={view === 'draft'}
          disabled={disabled}
          data-testid="status-view-draft"
          title="Widok szkicu: ciągła płachta z dodatkowym obszarem z prawej"
          onMouseDown={keepFocus}
          onClick={() => onView('draft')}
          className={`${BTN_BASE} ${view === 'draft' ? BTN_ON : BTN_OFF}`}
        >
          <PencilRuler size={12} />
        </button>
        <span className="w-px h-4 bg-[color:var(--h-3e3e3e,#3e3e3e)] mx-0.5" />
        <button
          type="button"
          role="switch"
          aria-checked={gridVisible}
          disabled={disabled}
          data-testid="status-grid"
          title="Siatka"
          onMouseDown={keepFocus}
          onClick={onToggleGrid}
          className={`${BTN_BASE} ${gridVisible ? BTN_ON : BTN_OFF}`}
        >
          <Grid3x3 size={12} />
        </button>
      </div>

      {/* Współrzędne kursora na arkuszu */}
      <span id={CURSOR_POS_ID} data-testid="status-cursor" className="w-[160px] shrink-0 overflow-hidden whitespace-nowrap text-right font-mono text-[11px] opacity-90">
        {'Pozycja: —'}
      </span>
    </div>
  );
};
