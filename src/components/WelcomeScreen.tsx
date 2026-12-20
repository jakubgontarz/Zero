/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FilePlus, FolderOpen, FileText, X } from 'lucide-react';
import type { RecentItem } from '../core/Recent.ts';
import { APP_INFO } from '../core/AppInfo.ts';

interface Props {
  recents: RecentItem[];
  onNew: () => void;
  onOpen: () => void;
  onOpenRecent: (item: RecentItem) => void;
  onRemoveRecent: (item: RecentItem) => void;
  onClearRecent: () => void;
}

const BTN =
  'h-8 px-4 flex items-center gap-2 bg-[color:var(--h-282828,#282828)] border border-[color:var(--h-3e3e3e,#3e3e3e)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)] cursor-pointer transition-colors';

/** „2 godz. temu”, „wczoraj”, „12.03.2026” */
function ago(t: number): string {
  const d = Date.now() - t;
  if (d < 60_000) return 'przed chwilą';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} min temu`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} godz. temu`;
  if (d < 2 * 86_400_000) return 'wczoraj';
  return new Date(t).toLocaleDateString('pl-PL');
}

/** Tło programu bez otwartych arkuszy: skróty do Nowy / Otwórz, lista ostatnich plików i nazwa programu. */
export const WelcomeScreen: React.FC<Props> = ({ recents, onNew, onOpen, onOpenRecent, onRemoveRecent, onClearRecent }) => (
  <div className="relative flex-1 min-h-0 select-none bg-[color:var(--h-252526,#252526)]" data-testid="welcome-screen">
    <div className="absolute left-6 bottom-5 pointer-events-none select-none text-6xl font-light tracking-wide text-[color:var(--h-cccccc,#cccccc)] opacity-60 leading-none" data-testid="welcome-logo">
      {APP_INFO.name}
    </div>
    <div className="absolute inset-0 overflow-auto" style={{ paddingLeft: 'clamp(24px, calc((100% - 600px) / 2), 304px)', paddingRight: 'clamp(24px, calc((100% - 600px) / 2), 304px)' }}>
      <div style={{ height: 'calc(50% - 16px)' }} />
      <div className="pb-8">
        <div className="flex items-center justify-center gap-2 mb-8">
          <button type="button" data-testid="welcome-new" onClick={onNew} className={BTN}>
            <FilePlus size={14} /> Nowy arkusz <span className="text-[color:var(--h-777777,#777777)]">Ctrl+N</span>
          </button>
          <button type="button" data-testid="welcome-open" onClick={onOpen} className={BTN}>
            <FolderOpen size={14} /> Otwórz <span className="text-[color:var(--h-777777,#777777)]">Ctrl+O</span>
          </button>
        </div>
        {recents.length > 0 ? (
          <>
            <div className="flex items-baseline justify-center gap-3 mb-3">
              <div className="text-sm text-[color:var(--h-cccccc,#cccccc)]">Ostatnio otwarte arkusze</div>
              <button type="button" data-testid="welcome-clear" onClick={onClearRecent} className="text-[11px] text-[color:var(--h-888888,#888888)] hover:text-[color:var(--t-white,#fff)] cursor-pointer">
                Wyczyść listę
              </button>
            </div>
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, 176px)', justifyContent: 'center' }} data-testid="welcome-recents">
              {recents.map((r) => (
                <div key={r.id} className="relative group" data-testid={`welcome-recent-${r.id}`}>
                  <button
                    type="button"
                    onClick={() => onOpenRecent(r)}
                    title={r.path || r.name}
                    className="block w-full text-left rounded border border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] hover:border-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-2d2d2d,#2d2d2d)] cursor-pointer transition-colors overflow-hidden"
                  >
                    <div className="h-[88px] flex items-center justify-center bg-[color:var(--h-1e1e1e,#1e1e1e)]">
                      <FileText size={34} className="text-[color:var(--h-555555,#555555)]" />
                    </div>
                    <div className="px-2 py-1.5">
                      <div className="text-xs text-[color:var(--h-dddddd,#dddddd)] truncate">{r.name}</div>
                      <div className="text-[10.5px] text-[color:var(--h-888888,#888888)]">{ago(r.time)}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Usuń z listy"
                    aria-label={`Usuń z listy: ${r.name}`}
                    onClick={() => onRemoveRecent(r)}
                    className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded bg-[color:var(--h-1e1e1e,#1e1e1e)]/80 text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)] hover:bg-[color:var(--h-444444,#444444)] cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-center text-[color:var(--h-888888,#888888)] text-sm">Brak otwartych arkuszy</div>
        )}
      </div>
    </div>
  </div>
);
