/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { settings } from './Settings.ts';

/**
 * Skróty klawiszowe poleceń z menu.
 *
 * Skrót to napis „kombinacja”: modyfikatory w stałej kolejności (ctrl, alt, shift) i klawisz, wszystko małymi literami,
 * np. `ctrl+j`, `ctrl+shift+k`, `alt+f2`. Klawisz wyznacza kod fizyczny (nie znak), więc skróty działają tak samo na
 * każdym układzie klawiatury, także na polskiej, gdzie Ctrl+Alt to AltGr. Zapamiętane w ustawieniach (`shortcuts`),
 * puste = brak skrótu.
 */

/**
 * Skróty wbudowane na stałe (nie można ich zmienić ani nadać drugi raz). Obsługuje je program bezpośrednio;
 * lista służy do wyświetlania i do wykrywania konfliktów.
 */
export const FIXED_SHORTCUTS: { combo: string; name: string }[] = [
  { combo: 'ctrl+f', name: 'Szukaj polecenia' },
  { combo: 'ctrl+z', name: 'Cofnij' },
  { combo: 'ctrl+y', name: 'Ponów' },
  { combo: 'ctrl+shift+z', name: 'Ponów' },
  { combo: 'ctrl+n', name: 'Nowy arkusz' },
  { combo: 'ctrl+o', name: 'Otwórz' },
  { combo: 'ctrl+s', name: 'Zapisz' },
  { combo: 'ctrl+shift+s', name: 'Zapisz jako' },
  { combo: 'ctrl+alt+s', name: 'Zapisz wszystkie' },
  { combo: 'ctrl+w', name: 'Zamknij' },
  { combo: 'ctrl+alt+w', name: 'Zamknij wszystkie' },
  { combo: 'ctrl+shift+w', name: 'Zamknij wszystkie' },
  { combo: 'ctrl+p', name: 'Drukuj' },
  { combo: 'ctrl+q', name: 'Wyjdź' },
  { combo: 'ctrl+0', name: 'Rozmiar rzeczywisty' },
  { combo: 'ctrl+9', name: 'Dopasuj szerokość do okna' },
  { combo: 'ctrl+=', name: 'Powiększ' },
  { combo: 'ctrl+shift+=', name: 'Powiększ' },
  { combo: 'ctrl+-', name: 'Zmniejsz' },
  { combo: 'alt+enter', name: 'Właściwości arkusza' },
];

/** Klawisze, które można nadać tylko z modyfikatorem (same zajmowałyby edycję tekstu i okna). */
const NEEDS_MODIFIER = new Set(['space', 'enter', 'tab', 'backspace', 'delete', 'escape', 'up', 'down', 'left', 'right', 'home', 'end', 'pageup', 'pagedown']);

const CODE_KEYS: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Enter: 'enter',
  NumpadEnter: 'enter',
  Space: 'space',
  Tab: 'tab',
  Backspace: 'backspace',
  Delete: 'delete',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end',
  PageUp: 'pageup',
  PageDown: 'pagedown',
  NumpadAdd: '=',
  NumpadSubtract: '-',
};

/** Klawisz (bez modyfikatorów) zdarzenia jako tekst; null dla samych modyfikatorów i klawiszy nieobsługiwanych. */
function keyName(e: KeyboardEvent): string | null {
  const c = e.code;
  if (!c) return e.key && e.key.length === 1 ? e.key.toLowerCase() : null;
  if (/^Key[A-Z]$/.test(c)) return c.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(c)) return c.slice(5);
  if (/^Numpad[0-9]$/.test(c)) return c.slice(6);
  if (/^F([1-9]|1[0-2])$/.test(c)) return c.toLowerCase();
  return CODE_KEYS[c] ?? null;
}

/** Kombinacja z naciśnięcia klawisza (`ctrl+shift+k`); null, gdy to sam modyfikator albo klawisz nieobsługiwany. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  const k = keyName(e);
  if (!k) return null;
  return (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey ? 'shift+' : '') + k;
}

/** Czy kombinacja jest dopuszczalnym skrótem (np. spacja i strzałki tylko z modyfikatorem). */
export function comboAllowed(combo: string): boolean {
  const parts = combo.split('+');
  const key = combo.endsWith('++') ? '+' : parts[parts.length - 1];
  const hasMod = combo.startsWith('ctrl+') || combo.startsWith('alt+');
  return hasMod || !NEEDS_MODIFIER.has(key);
}

const KEY_LABEL: Record<string, string> = {
  enter: 'Enter',
  space: 'Spacja',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Del',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  home: 'Home',
  end: 'End',
  pageup: 'PgUp',
  pagedown: 'PgDn',
  '=': '+',
};

/** Kombinacja do wyświetlenia: `ctrl+shift+k` → „Ctrl+Shift+K”. */
export function formatCombo(combo: string): string {
  if (!combo) return '';
  const out: string[] = [];
  let rest = combo;
  for (const m of ['ctrl', 'alt', 'shift']) {
    if (rest.startsWith(m + '+')) {
      out.push(m === 'ctrl' ? 'Ctrl' : m === 'alt' ? 'Alt' : 'Shift');
      rest = rest.slice(m.length + 1);
    }
  }
  // „=” z Shift to plus; sam znak „=” pokazujemy jako „=”
  const shifted = out.includes('Shift');
  const key = rest === '=' ? (shifted ? '+' : '=') : KEY_LABEL[rest] ?? rest.toUpperCase();
  if (rest === '=' && shifted) out.splice(out.indexOf('Shift'), 1);
  out.push(key);
  return out.join('+');
}

/**
 * Domyślne skróty poleceń z menu (identyfikator „Menu/Pozycja” → kombinacja). Użytkownik może je zmienić albo usunąć
 * w Edycja > Ustawienia > Skróty klawiszowe. Na razie pusta: dopisz tu skróty nowych poleceń.
 */
export const DEFAULT_COMMAND_KEYS: Record<string, string> = {};

/** Obowiązujący skrót polecenia (zmieniony przez użytkownika albo domyślny); '' = brak skrótu. */
export function commandKey(id: string): string {
  const o = settings.get().shortcuts[id];
  return o !== undefined ? o : DEFAULT_COMMAND_KEYS[id] ?? '';
}

/** Polecenie z menu dostępne do przypisania skrótu. */
export interface MenuCommand {
  /** stały identyfikator zapisywany w ustawieniach: „Menu/Podmenu/Pozycja” */
  id: string;
  /** nazwa menu */
  group: string;
  /** nazwa do wyświetlenia (z podmenu: „Podmenu › Pozycja”) */
  name: string;
  run: () => void;
  disabled: boolean;
  /** skrót wbudowany pokazywany w menu (np. Ctrl+Z): takie pozycje obsługuje program, a nie rejestr */
  builtin: boolean;
}

interface EntryLike {
  sep?: true;
  label?: string;
  onClick?: () => void;
  disabled?: boolean;
  hint?: string;
  submenu?: EntryLike[];
}

/** Czy opis po prawej stronie pozycji menu to skrót klawiszowy (a nie wskazówka w rodzaju „z efektami i maską”). */
const looksLikeShortcut = (h: string | undefined): boolean => !!h && /^(Ctrl|Alt|Shift|Del|F\d)/.test(h);

const plainLabel = (label: string): string => label.replace(/\s*\(.*\)\s*$/, '').replace(/[….]{1,3}$/, '').trim();

/** Zbiera wszystkie wykonywalne pozycje menu (z podmenu) jako polecenia, którym można przypisać skrót. */
export function collectMenuCommands(group: string, entries: EntryLike[], prefix: string[] = [], out: MenuCommand[] = []): MenuCommand[] {
  const seen = new Set(out.map((c) => c.id));
  for (const e of entries) {
    if (e.sep || !e.label) continue;
    const path = [...prefix, plainLabel(e.label)];
    if (e.submenu) {
      collectMenuCommands(group, e.submenu, path, out);
      continue;
    }
    if (!e.onClick) continue;
    let id = `${group}/${path.join('/')}`;
    for (let n = 2; seen.has(id); n++) id = `${group}/${path.join('/')} #${n}`;
    seen.add(id);
    out.push({ id, group, name: path.join(' › '), run: e.onClick, disabled: !!e.disabled, builtin: looksLikeShortcut(e.hint) });
  }
  return out;
}

/** Wstawia do pozycji menu aktualne skróty użytkownika jako podpowiedź po prawej stronie (pozycje z wbudowanym skrótem zostają). */
export function withShortcutHints<T extends EntryLike>(group: string, entries: T[], prefix: string[] = []): T[] {
  return entries.map((e) => {
    if (e.sep || !e.label) return e;
    const path = [...prefix, plainLabel(e.label)];
    if (e.submenu) return { ...e, submenu: withShortcutHints(group, e.submenu, path) };
    if (!e.onClick || looksLikeShortcut(e.hint)) return e;
    const k = commandKey(`${group}/${path.join('/')}`);
    return k ? { ...e, hint: formatCombo(k) } : e;
  });
}
