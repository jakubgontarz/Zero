/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { BUILTINS, CATEGORY_ORDER, CONSTANTS } from '../core/Builtins.ts';
import { DialogWindow } from './DialogWindow.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { btnPrimary } from './formBits.tsx';

/** Pomoc › Funkcje wbudowane: lista funkcji i stałych z wyszukiwarką (powstaje z rejestru, więc zawsze jest aktualna). */
export const FunctionsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useFormDialogKeys('functions-dialog', onClose, () => {});
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const match = (s: string): boolean => !needle || s.toLowerCase().includes(needle);
  const groups = CATEGORY_ORDER.map((cat) => ({
    cat,
    items: Object.entries(BUILTINS).filter(([name, b]) => b.cat === cat && (match(name) || match(b.doc) || match(b.sig))),
  })).filter((g) => g.items.length);
  const consts = Object.entries(CONSTANTS).filter(([n, c]) => match(n) || match(c.doc));
  return (
    <DialogWindow title="Funkcje wbudowane" width={640} modal testId="functions-dialog" onClose={onClose} autoFocus="input">
      <div className="px-4 pt-3 pb-2 text-[12px] text-[color:var(--h-dddddd,#dddddd)] flex flex-col min-h-0">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Szukaj funkcji (nazwa albo opis)…"
          data-testid="functions-search"
          className="mb-2 px-2 py-1 rounded bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-3e3e3e,#3e3e3e)] outline-none focus:border-[color:var(--h-007acc,#007acc)] select-text"
        />
        <div className="overflow-auto max-h-[60vh] select-text pr-1" data-testid="functions-list">
          {groups.map((g) => (
            <div key={g.cat} className="mb-3">
              <div className="font-semibold text-[color:var(--t-white,#fff)] mb-1">{g.cat}</div>
              {g.items.map(([name, b]) => (
                <div key={name} className="flex gap-3 py-0.5 border-t border-[color:var(--h-2b2b2b,#2b2b2b)]">
                  <code className="w-52 shrink-0 text-[color:var(--h-9cdcfe,#9cdcfe)]">{b.sig}</code>
                  <span>{b.doc}</span>
                </div>
              ))}
            </div>
          ))}
          {consts.length > 0 && (
            <div className="mb-2">
              <div className="font-semibold text-[color:var(--t-white,#fff)] mb-1">Stałe</div>
              {consts.map(([n, c]) => (
                <div key={n} className="flex gap-3 py-0.5 border-t border-[color:var(--h-2b2b2b,#2b2b2b)]">
                  <code className="w-52 shrink-0 text-[color:var(--h-9cdcfe,#9cdcfe)]">{n}</code>
                  <span>{c.doc}</span>
                </div>
              ))}
            </div>
          )}
          {!groups.length && !consts.length && <div className="py-4 text-[color:var(--h-999999,#999999)]">Nic nie znaleziono.</div>}
        </div>
      </div>
      <div className="flex justify-end px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" onClick={onClose} className={btnPrimary} data-testid="functions-close">
          Zamknij
        </button>
      </div>
    </DialogWindow>
  );
};
