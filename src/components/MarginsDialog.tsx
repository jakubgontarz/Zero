/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { effectiveBottomMm, fitMargins, MARGIN_MAX_MM, type Margins, type SheetData } from '../core/Worksheet.ts';
import { DialogWindow } from './DialogWindow.tsx';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { dialogOwnsKey } from '../core/dialogStack.ts';

interface Props {
  data: SheetData;
  onClose: () => void;
  onApply: (m: Margins) => void;
}

const fmt = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');
const parse = (t: string): number | null => {
  const n = Number(t.trim().replace(',', '.'));
  return t.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= MARGIN_MAX_MM ? n : null;
};

const SIDES: { key: keyof Margins; label: string }[] = [
  { key: 'top', label: 'Góra' },
  { key: 'bottom', label: 'Dół' },
  { key: 'left', label: 'Lewy' },
  { key: 'right', label: 'Prawy' },
];

/** Dokument > Marginesy > Własne…: cztery marginesy w milimetrach (okno można przesuwać za pasek tytułu). */
export const MarginsDialog: React.FC<Props> = ({ data, onClose, onApply }) => {
  const [txt, setTxt] = useState<Record<keyof Margins, string>>({
    top: fmt(data.margins.top),
    bottom: fmt(data.margins.bottom),
    left: fmt(data.margins.left),
    right: fmt(data.margins.right),
  });
  const vals = SIDES.map((s) => parse(txt[s.key]));
  const valid = vals.every((v) => v !== null);
  const m: Margins | null = valid ? { top: vals[0]!, bottom: vals[1]!, left: vals[2]!, right: vals[3]! } : null;

  // podgląd: po dopasowaniu do siatki i do minimalnego obszaru pisania
  let note = '';
  if (m) {
    const probe: SheetData = { ...data, margins: { ...m } };
    fitMargins(probe);
    const eff = effectiveBottomMm(probe);
    const cut = (Object.keys(m) as (keyof Margins)[]).some((k) => Math.abs(probe.margins[k] - m[k]) > 1e-6);
    note = `Dolny margines po dopasowaniu do siatki: ${fmt(eff)} mm.` + (cut ? ' Marginesy zostaną zmniejszone, by obszar pisania miał co najmniej 50 mm.' : '');
  }

  const ok = () => m && onApply(m);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'margins-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        ok();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return (
    <DialogWindow title="Marginesy" width={340} modal testId="margins-dialog" autoFocus="input" onClose={onClose}>
      <div className="px-4 pt-3 pb-2">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {SIDES.map((s, i) => (
            <label key={s.key} className="flex items-center justify-between gap-2 text-[12px] text-[color:var(--h-999999,#999999)]">
              {s.label}
              <span className="flex items-center gap-1">
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid={`margin-${s.key}`}
                  value={txt[s.key]}
                  onChange={(e) => setTxt({ ...txt, [s.key]: e.target.value })}
                  onFocus={(e) => e.currentTarget.select()}
                  className={`w-[62px] px-1.5 py-1 rounded bg-[color:var(--h-1e1e1e,#1e1e1e)] border text-right text-[12px] text-[color:var(--h-dddddd,#dddddd)] outline-none ${
                    vals[i] === null ? 'border-red-500' : 'border-[color:var(--h-3e3e3e,#3e3e3e)] focus:border-[color:var(--h-007acc,#007acc)]'
                  }`}
                />
                <span className="text-[11px]">mm</span>
              </span>
            </label>
          ))}
        </div>
        <div className="pt-3 text-[11px] text-[color:var(--h-999999,#999999)]" data-testid="margins-note">
          {m ? note : `Wpisz liczby od 0 do ${MARGIN_MAX_MM} mm.`}
        </div>
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" disabled={!m} onClick={ok} className={btnPrimary} data-testid="margins-ok">
          OK
        </button>
        <button type="button" onClick={onClose} className={btnGhost} data-testid="margins-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};
