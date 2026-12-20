/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { persist } from './Persist.ts';
import { THEME_IDS, ThemeId } from './Theme.ts';

/**
 * Ustawienia programu (Edycja > Ustawienia…). Jedno miejsce prawdy dla całego kodu: rdzeń czyta wartości przez
 * `settings.get()`, interfejs przez hook `useSettings()`. Zapis przy każdej zmianie (localStorage / plik w Tauri).
 */
export interface Settings {
  /** Co robi program po uruchomieniu: tworzy pusty nowy arkusz albo pokazuje ekran powitalny bez dokumentów */
  startupMode: 'new' | 'empty';
  /** Motyw całego interfejsu */
  theme: ThemeId;
  /** Kolor akcentu (#rrggbb) zamiast domyślnego niebieskiego */
  accent: string;
  // --- Widok (przełączniki z menu i paska statusu są zapamiętywane) ---
  grid: boolean;
  optionsBar: boolean;
  statusBar: boolean;
  /** Krok powiększenia przyciskami Powiększ / Pomniejsz (%) */
  zoomStep: number;
  /** Kółko myszy z Ctrl: krok powiększenia (%) */
  wheelZoomStep: number;
  // --- Skróty klawiszowe poleceń (tylko zmienione względem domyślnych: id polecenia -> kombinacja) ---
  shortcuts: Record<string, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  startupMode: 'new',
  theme: 'dark',
  accent: '#007acc',
  grid: false,
  optionsBar: true,
  statusBar: true,
  zoomStep: 10,
  wheelZoomStep: 10,
  shortcuts: {},
};

const KEY = 'zero.settings.v1';

type Listener = () => void;

class SettingsStore {
  private cur: Settings = { ...DEFAULT_SETTINGS, shortcuts: {} };
  private listeners = new Set<Listener>();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const raw = persist.get(KEY);
      if (raw) this.cur = this.sanitize(JSON.parse(raw));
    } catch {
      /* uszkodzony zapis: zostają wartości domyślne */
    }
  }

  /** Ponowne wczytanie po `initPersist()` (w Tauri stan przychodzi z pliku, nie z localStorage). */
  reload(): void {
    this.load();
    this.emit();
  }

  /** Scala wczytane wartości z domyślnymi: nieznane klucze są pomijane, a wartości złego typu zastępowane domyślnymi. */
  private sanitize(raw: unknown): Settings {
    const out: Settings = { ...DEFAULT_SETTINGS, shortcuts: {} };
    if (!raw || typeof raw !== 'object') return out;
    const r = raw as Record<string, unknown>;
    const o = out as unknown as Record<string, unknown>;
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (k === 'shortcuts') continue;
      if (typeof r[k] === typeof DEFAULT_SETTINGS[k]) o[k] = r[k];
    }
    if (out.startupMode !== 'empty') out.startupMode = 'new';
    if (!THEME_IDS.includes(out.theme)) out.theme = DEFAULT_SETTINGS.theme;
    if (!/^#[0-9a-fA-F]{6}$/.test(out.accent)) out.accent = DEFAULT_SETTINGS.accent;
    out.accent = out.accent.toLowerCase();
    out.zoomStep = Math.min(100, Math.max(1, out.zoomStep));
    out.wheelZoomStep = Math.min(100, Math.max(1, out.wheelZoomStep));
    const sc = r.shortcuts;
    if (sc && typeof sc === 'object') {
      for (const [id, v] of Object.entries(sc as Record<string, unknown>)) if (typeof v === 'string') out.shortcuts[id] = v;
    }
    return out;
  }

  /** Bieżące ustawienia (obiekt jest niezmienny: każda zmiana tworzy nowy). */
  get(): Settings {
    return this.cur;
  }

  set(patch: Partial<Settings>): void {
    let changed = false;
    for (const k of Object.keys(patch) as (keyof Settings)[]) {
      if (patch[k] !== this.cur[k]) changed = true;
    }
    if (!changed) return;
    this.cur = { ...this.cur, ...patch };
    this.persist();
    this.emit();
  }

  reset(): void {
    this.cur = { ...DEFAULT_SETTINGS, shortcuts: {} };
    this.persist();
    this.emit();
  }

  subscribe = (cb: Listener): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  private emit(): void {
    for (const l of [...this.listeners]) l();
  }

  private persist(): void {
    persist.set(KEY, JSON.stringify(this.cur));
  }
}

export const settings = new SettingsStore();

/** Bieżące ustawienia programu w komponencie; odświeża się po każdej zmianie. */
export function useSettings(): Settings {
  return useSyncExternalStore(settings.subscribe, () => settings.get());
}
