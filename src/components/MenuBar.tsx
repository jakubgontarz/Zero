/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MenuIcon, iconForLabel } from './icons.tsx';
import { ChevronRight } from 'lucide-react';
import React, { useState, useRef, useEffect } from 'react';

/** Pozycja menu rozwijanego: zwykła, z podmenu albo separator. */
export type MenuEntry =
  | { sep: true }
  | {
      label: string;
      testId?: string;
      onClick?: () => void;
      disabled?: boolean;
      /** Skrót klawiszowy albo krótka wskazówka po prawej stronie */
      hint?: string;
      /** Pozycja przełącznika: zaznaczona (✓) albo nie; undefined = zwykła pozycja */
      checked?: boolean;
      /** Menu zostaje otwarte po kliknięciu (np. przełącznik w podmenu) */
      keepOpen?: boolean;
      submenu?: MenuEntry[];
    };

/** Jedno menu paska: nazwa i pozycje. */
export interface MenuDef {
  id: string;
  label: string;
  entries: MenuEntry[];
  /** minimalna szerokość listy (px) */
  minWidth?: number;
}

interface MenuBarProps {
  menus: MenuDef[];
}

const ITEM = 'w-full text-left px-3 py-[2px] flex items-center justify-between gap-4';
const ITEM_ON = 'hover:bg-[color:var(--h-007acc,#007acc)] hover:text-white cursor-pointer';
const ITEM_OFF = 'opacity-40 cursor-default';

/** Lista pozycji menu; podmenu otwierają się z boku po najechaniu (położenie stałe, więc nie są przycinane przez menu). */
const MenuList: React.FC<{ entries: MenuEntry[]; onDone: () => void }> = ({ entries, onDone }) => {
  // kolumna ikon pojawia się tylko, gdy jakakolwiek pozycja listy ma ikonę (wtedy pozostałe mają puste miejsce)
  const reserve = entries.some((x) => !('sep' in x) && !x.submenu && !!iconForLabel(x.label)) || entries.some((x) => !('sep' in x) && !!x.submenu && !!iconForLabel(x.label));
  return (
  <>
    {entries.map((e, i) =>
      'sep' in e ? (
        <div key={i} className="h-[1px] bg-[color:var(--h-333333,#333333)] my-1" />
      ) : e.submenu ? (
        <SubMenuItem key={i} entry={e} onDone={onDone} reserve={reserve} />
      ) : (
        <button
          key={i}
          type="button"
          data-testid={e.testId}
          disabled={e.disabled}
          onClick={() => {
            if (e.disabled) return;
            e.onClick?.();
            if (!e.keepOpen) onDone();
          }}
          className={`${ITEM} ${e.disabled ? ITEM_OFF : ITEM_ON}`}
        >
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <MenuIcon label={e.label} reserve={reserve} checked={e.checked} />
            {e.label}
          </span>
          {e.hint && <span className="text-[color:var(--h-888888,#888888)] text-[11px]">{e.hint}</span>}
        </button>
      )
    )}
  </>
  );
};

const SubMenuItem: React.FC<{ entry: Extract<MenuEntry, { label: string }>; onDone: () => void; reserve?: boolean }> = ({ entry, onDone, reserve = false }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const items = entry.submenu ?? [];
  const open = () => {
    if (entry.disabled || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const want = Math.min(window.innerHeight - 16, items.length * 22 + 12);
    const top = Math.max(8, Math.min(r.top - 4, window.innerHeight - 8 - want));
    const width = 230;
    const left = r.right + width > window.innerWidth ? Math.max(0, r.left - width) : r.right - 1;
    setPos({ left, top, maxHeight: window.innerHeight - top - 8 });
  };
  return (
    <div ref={ref} onMouseEnter={open} onMouseLeave={() => setPos(null)} className="relative">
      <button
        type="button"
        data-testid={entry.testId}
        disabled={entry.disabled}
        onClick={open}
        className={`${ITEM} ${entry.disabled ? ITEM_OFF : pos ? 'bg-[color:var(--h-007acc,#007acc)] text-white cursor-pointer' : ITEM_ON}`}
      >
        <span className="flex items-center gap-1.5"><MenuIcon label={entry.label} reserve={reserve} />{entry.label}</span>
        <ChevronRight size={13} className="opacity-80" />
      </button>
      {pos && (
        <div
          className="fixed min-w-[230px] bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[#3f3f46] shadow-xl py-1 text-[12px] text-[color:var(--h-cccccc,#cccccc)] overflow-y-auto z-[60]"
          style={{ left: pos.left, top: pos.top, maxHeight: pos.maxHeight }}
        >
          <MenuList entries={items} onDone={onDone} />
        </div>
      )}
    </div>
  );
};

export const MenuBar: React.FC<MenuBarProps> = ({ menus }) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div
      ref={menuRef}
      data-testid="menu-bar"
      className="h-6 bg-[color:var(--h-252526,#252526)] select-none flex items-center px-1 text-[12px] text-[color:var(--h-e0e0e0,#e0e0e0)] border-b border-[color:var(--h-1b1b1b,#1b1b1b)] relative z-50"
    >
      {menus.map((m) => (
        <div key={m.id} className="relative">
          <button
            type="button"
            data-testid={`menu-${m.id}`}
            onClick={() => setOpenMenu(openMenu === m.id ? null : m.id)}
            onMouseEnter={() => openMenu && setOpenMenu(m.id)}
            className={`px-2.5 py-0.5 rounded-sm hover:bg-[color:var(--h-383838,#383838)] transition-colors cursor-pointer ${
              openMenu === m.id ? 'bg-[color:var(--h-383838,#383838)] text-[color:var(--t-white,#fff)]' : ''
            }`}
          >
            {m.label}
          </button>
          {openMenu === m.id && (
            <div
              data-testid={`${m.id}-menu`}
              className="absolute left-0 top-full mt-0.5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[#3f3f46] shadow-xl py-1 text-[12px] text-[color:var(--h-cccccc,#cccccc)] overflow-y-auto"
              style={{ minWidth: m.minWidth ?? 240, maxHeight: 'calc(100vh - 64px)' }}
            >
              <MenuList entries={m.entries} onDone={() => setOpenMenu(null)} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
