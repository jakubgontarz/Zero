/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FilePlus, FolderOpen, Save, SaveAll, Printer, Settings, X, XCircle, Undo2, Redo2, Clock, FileText, ZoomIn, ZoomOut, Maximize, ScanLine, Grid3x3, LogOut, Info, PanelTop, PanelBottom, Search } from 'lucide-react';

// ==== Ikony pozycji menu ====
type Icon = React.ComponentType<{ size?: number; className?: string }>;

/** Reguły: wzorzec etykiety pozycji menu → ikona (pierwsza pasująca). Pozycje bez reguły zostają bez ikony. */
const RULES: [RegExp, Icon][] = [
  [/^Nowy/, FilePlus],
  [/^Otwórz/, FolderOpen],
  [/^Najnowsze/, Clock],
  [/^Zapisz wszystkie/, SaveAll],
  [/^Zapisz/, Save],
  [/^Drukuj/, Printer],
  [/^Zamknij wszystkie/, XCircle],
  [/^Zamknij/, X],
  [/^Ustawienia/, Settings],
  [/^Właściwości/, FileText],
  [/^Cofnij/, Undo2],
  [/^Ponów/, Redo2],
  [/^Szukaj/, Search],
  [/^Powiększ/, ZoomIn],
  [/^Zmniejsz$/, ZoomOut],
  [/^Dopasuj/, Maximize],
  [/^Rozmiar rzeczywisty/, ScanLine],
  [/^Siatka/, Grid3x3],
  [/^Pasek opcji/, PanelTop],
  [/^Pasek statusu/, PanelBottom],
  [/^Wyjdź/, LogOut],
  [/^O programie/, Info],
];

export function iconForLabel(label: string): Icon | undefined {
  for (const [re, ic] of RULES) if (re.test(label)) return ic;
  return undefined;
}

/** Ikona pozycji (14 px) w stałej kolumnie, żeby nazwy w całej liście zaczynały się w tym samym miejscu. */
export const MenuIcon: React.FC<{ label: string; reserve: boolean; checked?: boolean }> = ({ label, reserve, checked }) => {
  const I = iconForLabel(label);
  if (!reserve && checked === undefined) return null;
  // pozycja przełącznika: włączona ma ikonę na tle w kolorze akcentu, a bez ikony — znacznik ✓
  const mark = checked !== undefined && !I ? (checked ? '✓' : '') : null;
  return (
    <span
      data-checked={checked === undefined ? undefined : String(checked)}
      className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-sm ${checked ? 'bg-[color:var(--h-094771,#094771)] ring-1 ring-[color:var(--h-007acc,#007acc)] text-white' : ''}`}
    >
      {I ? <I size={14} /> : mark}
    </span>
  );
};
