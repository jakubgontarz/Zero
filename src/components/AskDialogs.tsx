/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { dialogOwnsKey } from '../core/dialogStack.ts';
import { APP_INFO } from '../core/AppInfo.ts';

export type UnsavedAnswer = 'save' | 'discard' | 'cancel';

interface UnsavedProps {
  /** Nazwy niezapisanych dokumentów (jedna = klasyczne pytanie o ten plik) */
  names: string[];
  /** Co użytkownik próbuje zrobić: do opisu i etykiet */
  action: 'close' | 'exit';
  onAnswer: (a: UnsavedAnswer) => void;
}

/** Standardowe pytanie „Zapisać zmiany?” (Zapisz / Nie zapisuj / Anuluj). */
export const UnsavedDialog: React.FC<UnsavedProps> = ({ names, action, onAnswer }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'unsaved-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onAnswer('cancel');
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        onAnswer('save');
      } else if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onAnswer('discard');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  const many = names.length > 1;
  return (
    <DialogWindow title={APP_INFO.name} width={440} modal testId="unsaved-dialog" onClose={() => onAnswer('cancel')} autoFocus="[data-default]">
      <div className="px-5 pt-3 pb-4 text-[13px] text-[color:var(--h-dddddd,#dddddd)]" data-testid="unsaved-text">
        {many ? (
          <>
            <div className="mb-1.5">Niezapisane zmiany w {names.length} arkuszach:</div>
            <ul className="list-disc pl-5 text-[12px] text-[color:var(--h-bbbbbb,#bbbbbb)] max-h-[140px] overflow-y-auto">
              {names.map((n, i) => (
                <li key={i} className="break-all">{n}</li>
              ))}
            </ul>
            <div className="mt-2">{action === 'exit' ? 'Czy zapisać zmiany przed zamknięciem programu?' : 'Czy zapisać zmiany przed zamknięciem?'}</div>
          </>
        ) : (
          <div>
            Czy zapisać zmiany w arkuszu <b className="break-all">„{names[0]}”</b> przed zamknięciem?
            <div className="text-[12px] text-[color:var(--h-999999,#999999)] mt-1.5">Jeśli nie zapiszesz, ostatnie zmiany zostaną utracone.</div>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default onClick={() => onAnswer('save')} className={btnPrimary} data-testid="unsaved-save">
          {many ? 'Zapisz wszystkie' : 'Zapisz'}
        </button>
        <button type="button" onClick={() => onAnswer('discard')} className={btnGhost} data-testid="unsaved-discard">
          Nie zapisuj
        </button>
        <button type="button" onClick={() => onAnswer('cancel')} className={btnGhost} data-testid="unsaved-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};

export type MissingAnswer = 'search' | 'remove' | 'cancel';

/** Plik z listy ostatnich nie istnieje na dysku: usuń wpis z listy, wyszukaj plik albo nic nie rób. */
export const MissingFileDialog: React.FC<{ name: string; path?: string; onAnswer: (a: MissingAnswer) => void }> = ({ name, path, onAnswer }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'missing-file-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onAnswer('cancel');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return (
    <DialogWindow title={APP_INFO.name} width={460} modal testId="missing-file-dialog" onClose={() => onAnswer('cancel')} autoFocus="[data-default]">
      <div className="px-5 pt-3 pb-4 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        Nie znaleziono pliku <b className="break-all">„{name}”</b>.
        {path && <div className="text-[12px] text-[color:var(--h-999999,#999999)] mt-1.5 break-all" data-testid="missing-file-path">{path}</div>}
        <div className="mt-2">Plik został przeniesiony, zmieniono jego nazwę albo został usunięty. Co zrobić?</div>
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default onClick={() => onAnswer('search')} className={btnPrimary} data-testid="missing-search">
          Wyszukaj na dysku…
        </button>
        <button type="button" onClick={() => onAnswer('remove')} className={btnGhost} data-testid="missing-remove">
          Usuń z listy
        </button>
        <button type="button" onClick={() => onAnswer('cancel')} className={btnGhost} data-testid="missing-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};
