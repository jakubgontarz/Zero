/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Budowniczowie menu paska górnego: Plik, Edycja, Widok, Pomoc. Tu dopisuje się nowe pozycje programu. */
import type { MenuEntry } from './MenuBar.tsx';
import type { RecentItem } from '../core/Recent.ts';

const sep: MenuEntry = { sep: true };

// ---- Plik ----
export interface FileMenuActions {
  newDoc: () => void;
  open: () => void;
  openRecent: (item: RecentItem) => void;
  clearRecent: () => void;
  save: () => void;
  saveAs: () => void;
  saveAll: () => void;
  print: () => void;
  properties: () => void;
  close: () => void;
  closeAll: () => void;
  exit: () => void;
}

export interface FileMenuState {
  hasDoc: boolean;
  /** Liczba dokumentów z niezapisanymi zmianami */
  dirtyCount: number;
  recents: RecentItem[];
  /** Wyjście z programu ma sens tylko w aplikacji natywnej (w przeglądarce zamyka się kartę) */
  canExit: boolean;
}

export function buildFileMenu(state: FileMenuState, act: FileMenuActions): MenuEntry[] {
  const none = !state.hasDoc;
  const recent: MenuEntry[] = state.recents.length
    ? [
        ...state.recents.map<MenuEntry>((r, i) => ({
          label: `${i + 1}. ${r.name}`,
          testId: `menu-recent-${i}`,
          onClick: () => act.openRecent(r),
        })),
        sep,
        { label: 'Wyczyść listę', testId: 'menu-recent-clear', onClick: act.clearRecent },
      ]
    : [{ label: 'Brak ostatnio otwartych plików', disabled: true }];
  return [
    { label: 'Nowy', testId: 'menu-new', onClick: act.newDoc, hint: 'Ctrl+N' },
    { label: 'Otwórz...', testId: 'menu-open', onClick: act.open, hint: 'Ctrl+O' },
    { label: 'Najnowsze', testId: 'menu-recent', submenu: recent },
    sep,
    { label: 'Zapisz', testId: 'menu-save', onClick: act.save, disabled: none, hint: 'Ctrl+S' },
    { label: 'Zapisz jako...', testId: 'menu-save-as', onClick: act.saveAs, disabled: none, hint: 'Ctrl+Shift+S' },
    { label: 'Zapisz wszystkie', testId: 'menu-save-all', onClick: act.saveAll, disabled: state.dirtyCount === 0, hint: 'Ctrl+Alt+S' },
    sep,
    { label: 'Drukuj...', testId: 'menu-print', onClick: act.print, disabled: none, hint: 'Ctrl+P' },
    { label: 'Właściwości arkusza...', testId: 'menu-properties', onClick: act.properties, disabled: none, hint: 'Alt+Enter' },
    sep,
    { label: 'Zamknij', testId: 'menu-close', onClick: act.close, disabled: none, hint: 'Ctrl+W' },
    { label: 'Zamknij wszystkie', testId: 'menu-close-all', onClick: act.closeAll, disabled: none, hint: 'Ctrl+Alt+W' },
    sep,
    { label: state.canExit ? 'Wyjdź' : 'Wyjdź (zamknij kartę)', testId: 'menu-exit', onClick: act.exit, hint: 'Ctrl+Q' },
  ];
}

// ---- Edycja ----
export interface EditMenuActions {
  undo: () => void;
  redo: () => void;
  cut: () => void;
  copy: () => void;
  paste: () => void;
  openSearch: () => void;
  openSettings: () => void;
}

export interface EditMenuState {
  canUndo: boolean;
  canRedo: boolean;
}

/** Menu „Edycja”. `state` = null oznacza brak dokumentu: wszystko poza Ustawieniami jest wyszarzone. */
export function buildEditMenu(state: EditMenuState | null, act: EditMenuActions): MenuEntry[] {
  return [
    { label: 'Cofnij', testId: 'menu-undo', onClick: act.undo, disabled: !state?.canUndo, hint: 'Ctrl+Z' },
    { label: 'Ponów', testId: 'menu-redo', onClick: act.redo, disabled: !state?.canRedo, hint: 'Ctrl+Y' },
    sep,
    { label: 'Wytnij', testId: 'menu-cut', onClick: act.cut, disabled: !state, hint: 'Ctrl+X' },
    { label: 'Kopiuj', testId: 'menu-copy', onClick: act.copy, disabled: !state, hint: 'Ctrl+C' },
    { label: 'Wklej', testId: 'menu-paste', onClick: act.paste, disabled: !state, hint: 'Ctrl+V' },
    sep,
    { label: 'Szukaj polecenia...', testId: 'menu-search', onClick: act.openSearch, hint: 'Ctrl+F' },
    sep,
    { label: 'Ustawienia...', testId: 'menu-settings', onClick: act.openSettings },
  ];
}

// ---- Widok ----
export interface ViewMenuActions {
  zoomIn: () => void;
  zoomOut: () => void;
  actualSize: () => void;
  fitWidth: () => void;
  toggleGrid: () => void;
  toggleOptionsBar: () => void;
  toggleStatusBar: () => void;
}

export interface ViewMenuState {
  grid: boolean;
  optionsBar: boolean;
  statusBar: boolean;
}

/** Menu „Widok”. `hasDoc` = false wyszarza polecenia dotyczące arkusza (paski można przełączać zawsze). */
export function buildViewMenu(hasDoc: boolean, state: ViewMenuState, act: ViewMenuActions): MenuEntry[] {
  return [
    { label: 'Powiększ', testId: 'menu-zoom-in', onClick: act.zoomIn, disabled: !hasDoc, hint: 'Ctrl++' },
    { label: 'Zmniejsz', testId: 'menu-zoom-out', onClick: act.zoomOut, disabled: !hasDoc, hint: 'Ctrl+-' },
    { label: 'Rozmiar rzeczywisty', testId: 'menu-zoom-actual', onClick: act.actualSize, disabled: !hasDoc, hint: 'Ctrl+0' },
    { label: 'Dopasuj szerokość do okna', testId: 'menu-zoom-fit', onClick: act.fitWidth, disabled: !hasDoc, hint: 'Ctrl+9' },
    sep,
    { label: 'Siatka', testId: 'menu-grid', onClick: act.toggleGrid, checked: state.grid, keepOpen: true },
    { label: 'Pasek opcji', testId: 'menu-options-bar', onClick: act.toggleOptionsBar, checked: state.optionsBar, keepOpen: true },
    { label: 'Pasek statusu', testId: 'menu-status-bar', onClick: act.toggleStatusBar, checked: state.statusBar, keepOpen: true },
  ];
}

// ---- Dokument ----
export interface DocumentMenuState {
  hasDoc: boolean;
  /** wspólna wartość marginesów (mm), gdy wszystkie cztery są równe; inaczej null */
  marginAll: number | null;
  gridMm: number;
  view: 'page' | 'draft';
}
export interface DocumentMenuActions {
  setMargins: (mm: number) => void;
  customMargins: () => void;
  setGrid: (mm: number) => void;
  setView: (v: 'page' | 'draft') => void;
}
const mmText = (v: number): string => String(v).replace('.', ',');
export function buildDocumentMenu(state: DocumentMenuState, act: DocumentMenuActions, presets: number[]): MenuEntry[] {
  const d = !state.hasDoc;
  const isPreset = state.marginAll !== null && presets.some((p) => Math.abs(p - state.marginAll!) < 1e-6);
  return [
    {
      label: 'Marginesy',
      testId: 'menu-margins',
      disabled: d,
      submenu: [
        ...presets.map((p) => ({
          label: `Wszystkie ${mmText(p)} mm`,
          testId: `menu-margins-${mmText(p)}`,
          onClick: () => act.setMargins(p),
          checked: state.marginAll !== null && Math.abs(state.marginAll - p) < 1e-6,
        })),
        sep,
        { label: 'Własne…', testId: 'menu-margins-custom', onClick: act.customMargins, checked: !isPreset },
      ],
    },
    {
      label: 'Siatka',
      testId: 'menu-grid-density',
      disabled: d,
      submenu: [
        { label: 'Zwykła (5 mm)', testId: 'menu-grid-5', onClick: () => act.setGrid(5), checked: state.gridMm === 5 },
        { label: 'Gęsta (2,5 mm)', testId: 'menu-grid-2_5', onClick: () => act.setGrid(2.5), checked: state.gridMm === 2.5 },
      ],
    },
    sep,
    { label: 'Widok strony', testId: 'menu-view-page', onClick: () => act.setView('page'), disabled: d, checked: state.view === 'page' },
    { label: 'Widok szkicu', testId: 'menu-view-draft', onClick: () => act.setView('draft'), disabled: d, checked: state.view === 'draft' },
  ];
}

// ---- Pomoc ----
export function buildHelpMenu(act: { about: () => void; functions: () => void }): MenuEntry[] {
  return [
    { label: 'Funkcje wbudowane…', testId: 'menu-functions', onClick: act.functions },
    sep,
    { label: 'O programie...', testId: 'menu-about', onClick: act.about },
  ];
}
