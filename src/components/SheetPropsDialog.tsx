/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { PAGE_LIMITS, type SheetData } from '../core/Worksheet.ts';
import { DialogWindow } from './DialogWindow.tsx';
import { ScrubField } from './ScrubField.tsx';
import { btnGhost, btnPrimary, SectionTitle } from './formBits.tsx';
import { dialogOwnsKey } from '../core/dialogStack.ts';

export interface SheetFileInfo {
  name: string;
  /** Pełna ścieżka (Tauri) albo sama nazwa pliku (przeglądarka); null = arkusz jeszcze niezapisany */
  location: string | null;
  fileSize: number | null;
  savedAt: number | null;
  dirty: boolean;
}

interface Props {
  data: SheetData;
  file: SheetFileInfo;
  historySteps: { undo: number; redo: number };
  onClose: () => void;
  /** Zmiana wymiarów strony arkusza */
  onChangePage: (width: number, height: number) => void;
}

const humanBytes = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} kB` : `${n} B`);

const Row: React.FC<{ k: string; v: React.ReactNode; testId?: string }> = ({ k, v, testId }) => (
  <div className="flex justify-between gap-4 py-[3px] text-[12px]" data-testid={testId}>
    <span className="text-[color:var(--h-999999,#999999)] shrink-0">{k}</span>
    <span className="text-[color:var(--h-dddddd,#dddddd)] text-right break-all">{v}</span>
  </div>
);

/** Alt+Enter: informacje o pliku i arkuszu oraz wymiary strony. */
export const SheetPropsDialog: React.FC<Props> = ({ data, file, historySteps, onClose, onChangePage }) => {
  const [w, setW] = useState(data.page.width);
  const [h, setH] = useState(data.page.height);
  const changed = w !== data.page.width || h !== data.page.height;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'sheetprops-dialog')) return;
      if (e.key === 'Escape' || (e.key === 'Enter' && !(e.target instanceof HTMLElement && e.target.closest('input')))) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return (
    <DialogWindow title="Właściwości arkusza" width={470} modal testId="sheetprops-dialog" onClose={onClose}>
      <div className="px-4 pt-1 pb-3 max-h-[70vh] overflow-y-auto">
        <SectionTitle>Plik</SectionTitle>
        <Row k="Nazwa" v={file.name} testId="sp-name" />
        <Row k="Położenie" v={file.location ?? 'Arkusz jeszcze nie został zapisany'} testId="sp-location" />
        <Row k="Rozmiar pliku na dysku" v={file.fileSize !== null ? `${humanBytes(file.fileSize)} (${file.fileSize.toLocaleString('pl-PL')} B)` : '—'} />
        <Row k="Ostatni zapis" v={file.savedAt ? new Date(file.savedAt).toLocaleString('pl-PL') : '—'} />
        <Row k="Stan" v={file.dirty ? 'Zmieniony od ostatniego zapisu' : 'Bez zmian'} testId="sp-state" />

        <SectionTitle>Strona</SectionTitle>
        <div className="flex items-center justify-between gap-3 py-1">
          <span className="text-[12px] text-[color:var(--h-999999,#999999)]">Szerokość</span>
          <ScrubField value={w} min={PAGE_LIMITS.minW} max={PAGE_LIMITS.maxW} suffix=" px" width={170} tall testId="sp-width" onChange={setW} />
        </div>
        <div className="flex items-center justify-between gap-3 py-1">
          <span className="text-[12px] text-[color:var(--h-999999,#999999)]">Wysokość</span>
          <ScrubField value={h} min={PAGE_LIMITS.minH} max={PAGE_LIMITS.maxH} suffix=" px" width={170} tall logScale testId="sp-height" onChange={setH} />
        </div>
        <div className="flex justify-end pt-1">
          <button type="button" disabled={!changed} onClick={() => onChangePage(w, h)} className={btnPrimary} data-testid="sp-apply">
            Zastosuj
          </button>
        </div>

        <SectionTitle>Zawartość</SectionTitle>
        <Row k="Regiony" v={data.regions.length} testId="sp-regions" />
        <Row k="Historia (cofnij / ponów)" v={`${historySteps.undo} / ${historySteps.redo}`} />
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" onClick={onClose} className={btnGhost} data-testid="sp-close">
          Zamknij
        </button>
      </div>
    </DialogWindow>
  );
};
