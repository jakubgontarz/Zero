/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Select } from './Select.tsx';
import { ScrubField } from './ScrubField.tsx';
import { dialogOwnsKey } from '../core/dialogStack.ts';
import { ACCENT_PRESETS, THEME_IDS, THEME_LABEL, mapHex } from '../core/Theme.ts';
import React, { useEffect, useRef, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { SegSwitch } from './Switches.tsx';
import { DialogWindow } from './DialogWindow.tsx';
import { DEFAULT_SETTINGS, settings, useSettings, type Settings } from '../core/Settings.ts';
import { DEFAULT_COMMAND_KEYS, FIXED_SHORTCUTS, comboAllowed, comboFromEvent, commandKey, formatCombo, type MenuCommand } from '../core/Keys.ts';
import { persist } from '../core/Persist.ts';
import { openFiles, saveFile } from '../platform/index.ts';

type Cat = 'look' | 'general' | 'keys';

const CATS: { id: Cat; label: string }[] = [
  { id: 'look', label: 'Wygląd' },
  { id: 'general', label: 'Ogólne' },
  { id: 'keys', label: 'Skróty klawiszowe' },
];

const inputCls = 'h-6 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)]';

const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode; testId?: string; stack?: boolean }> = ({ label, hint, children, testId, stack }) => (
  <div className={`flex gap-4 py-2 border-b border-[color:var(--h-2a2a2a,#2a2a2a)] ${stack ? 'flex-col gap-1.5' : 'items-start justify-between'}`} data-testid={testId}>
    <div className="min-w-0">
      <div className="text-[color:var(--h-d4d4d4,#d4d4d4)]">{label}</div>
      {hint && <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mt-0.5 leading-snug">{hint}</div>}
    </div>
    {/* stack: pola i przyciski pod opisem, na całą szerokość (długie ścieżki nie ściskają opisu) */}
    <div className={stack ? 'flex items-center gap-1.5 min-w-0' : 'shrink-0 flex items-center gap-1.5'}>{children}</div>
  </div>
);

const Toggle: React.FC<{ k: keyof Settings; label: string; hint?: string }> = ({ k, label, hint }) => {
  const c = useSettings();
  const on = c[k] as boolean;
  return (
    <Row label={label} hint={hint} testId={`set-${k}`}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        data-testid={`set-${k}-switch`}
        onClick={() => settings.set({ [k]: !on } as Partial<Settings>)}
        className={`w-9 h-5 rounded-full relative cursor-pointer transition-colors ${on ? 'bg-[color:var(--h-007acc,#007acc)]' : 'bg-[color:var(--h-444444,#444444)]'}`}
      >
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </Row>
  );
};

const ThemeRows: React.FC = () => {
  const c = useSettings();
  const isPreset = ACCENT_PRESETS.some((p) => p.hex === c.accent);
  return (
    <>
      <Row label="Motyw interfejsu" testId="set-theme">
        <div className="flex gap-1.5">
          {THEME_IDS.map((t) => {
            const bg = mapHex('#1e1e1e', t, c.accent);
            const pn = mapHex('#2a2a2a', t, c.accent);
            const tx = mapHex('#cccccc', t, c.accent);
            const on = c.theme === t;
            return (
              <button
                key={t}
                type="button"
                data-testid={`set-theme-${t}`}
                aria-pressed={on}
                onClick={() => settings.set({ theme: t })}
                className={`w-[70px] rounded border-2 overflow-hidden text-[10.5px] cursor-pointer ${on ? 'border-[color:var(--accent)]' : 'border-[color:var(--h-444444,#444444)]'}`}
                style={{ background: bg, color: tx }}
              >
                <div className="h-5 flex items-end px-1 pb-0.5 gap-0.5" style={{ background: pn }}>
                  <span className="w-3 h-1.5 rounded-sm" style={{ background: c.accent }} />
                  <span className="w-5 h-1 rounded-sm" style={{ background: tx, opacity: 0.5 }} />
                </div>
                <div className="py-0.5 text-center">{THEME_LABEL[t]}</div>
              </button>
            );
          })}
        </div>
      </Row>
      <Row label="Kolor akcentu" testId="set-accent">
        <div className="flex flex-wrap gap-1.5 justify-end max-w-[350px] items-center">
          {ACCENT_PRESETS.map((p) => (
            <button
              key={p.hex}
              type="button"
              title={p.name}
              aria-label={p.name}
              aria-pressed={c.accent === p.hex}
              data-testid={`set-accent-${p.hex.slice(1)}`}
              onClick={() => settings.set({ accent: p.hex })}
              className={`w-5 h-5 rounded-full cursor-pointer border-2 ${c.accent === p.hex ? 'border-[color:var(--t-white,#fff)]' : 'border-transparent'}`}
              style={{ background: p.hex, boxShadow: c.accent === p.hex ? '0 0 0 1px ' + p.hex : undefined }}
            />
          ))}
          <span
            title="Własny kolor"
            data-testid="set-accent-custom"
            className={`relative w-5 h-5 rounded-full border-2 ${!isPreset ? 'border-[color:var(--t-white,#fff)]' : 'border-[color:var(--h-444444,#444444)]'}`}
            style={{ background: isPreset ? 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' : c.accent }}
          >
                        <input type="color" value={c.accent} onChange={(e) => settings.set({ accent: e.target.value.toLowerCase() })} className="absolute inset-0 w-full h-full rounded-full opacity-0 cursor-pointer p-0" />
          </span>
        </div>
      </Row>
    </>
  );
};

const Choice: React.FC<{ k: keyof Settings; label: string; hint?: string; options: { value: string | number; label: string }[] }> = ({ k, label, hint, options }) => {
  const c = useSettings();
  const cur = c[k] as string | number;
  return (
    <Row label={label} hint={hint} testId={`set-${k}`}>
      {options.length === 2 ? (
        <SegSwitch
          testId={`set-${k}-select`}
          value={String(cur)}
          options={options.map((o) => ({ value: String(o.value), label: o.label }))}
          onChange={(raw) => settings.set({ [k]: typeof DEFAULT_SETTINGS[k] === 'number' ? Number(raw) : raw } as Partial<Settings>)}
        />
      ) : (
      <Select
        data-testid={`set-${k}-select`}
        value={String(cur)}
        onChange={(e) => {
          const raw = e.target.value;
          settings.set({ [k]: typeof DEFAULT_SETTINGS[k] === 'number' ? Number(raw) : raw } as Partial<Settings>);
        }}
        className={`${inputCls} cursor-pointer`}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </Select>
      )}
    </Row>
  );
};

/** Pole liczbowe jak w reszcie programu: suwak (przeciąganie po polu, kółko, klik = wpisanie wartości), ograniczone do zakresu. */
const NumberRow: React.FC<{ k: keyof Settings; label: string; hint?: string; min: number; max: number; unit?: string; step?: number; log?: boolean }> = ({ k, label, hint, min, max, unit, step = 1, log }) => {
  const c = useSettings();
  const cur = c[k] as number;
  return (
    <Row label={label} hint={hint} testId={`set-${k}`}>
      <ScrubField
        testId={`set-${k}-input`}
        value={cur}
        min={min}
        max={max}
        step={step}
        logScale={log && min > 0}
        suffix={unit ? ` ${unit}` : ''}
        width={170}
        tall
        onChange={(v) => settings.set({ [k]: v } as Partial<Settings>)}
      />
    </Row>
  );
};

/** Pole skrótu: klik, potem kombinacja (np. Ctrl+Shift+K). Backspace / Del usuwa skrót, Esc anuluje. */
const KeyRow: React.FC<{
  id: string;
  name: string;
  combo: string;
  defCombo: string;
  capturing: boolean;
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
  onAssign: (combo: string) => void;
  onClear: () => void;
}> = ({ id, name, combo, defCombo, capturing, disabled, onStart, onStop, onAssign, onClear }) => {
  const changed = combo !== defCombo;
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-[color:var(--h-2a2a2a,#2a2a2a)]" data-testid={`keyrow-${id}`}>
      <span className={`truncate pr-2 ${disabled ? 'text-[color:var(--h-888888,#888888)]' : 'text-[color:var(--h-d4d4d4,#d4d4d4)]'}`} title={name}>
        {name}
      </span>
      <span className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-testid={`key-${id}`}
          data-capturing={capturing ? '1' : undefined}
          onClick={() => (capturing ? onStop() : onStart())}
          onBlur={onStop}
          onKeyDown={(e) => {
            if (!capturing) return;
            if (e.key === 'Tab') return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') {
              onStop();
              return;
            }
            if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
              onClear();
              return;
            }
            const c = comboFromEvent(e.nativeEvent);
            if (c) onAssign(c);
          }}
          className={`h-6 min-w-[104px] px-2 rounded border text-xs cursor-pointer text-center ${
            capturing
              ? 'border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)] text-white'
              : changed
                ? 'border-[#c9a227] text-[#ffd866] bg-[color:var(--h-1e1e1e,#1e1e1e)]'
                : 'border-[color:var(--h-444444,#444444)] text-[color:var(--t-white,#fff)] bg-[color:var(--h-1e1e1e,#1e1e1e)]'
          }`}
        >
          {capturing ? 'naciśnij skrót…' : combo ? formatCombo(combo) : 'brak'}
        </button>
        <button
          type="button"
          title="Usuń skrót"
          aria-label={`Usuń skrót: ${name}`}
          data-testid={`key-clear-${id}`}
          disabled={!combo}
          onClick={onClear}
          className="w-5 h-6 text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)] disabled:opacity-25 disabled:cursor-default cursor-pointer"
        >
          ×
        </button>
      </span>
    </div>
  );
};

/**
 * Tabela skrótów: wszystkie polecenia z menu. Skrót to dowolna kombinacja z Ctrl, Alt i Shift
 * (albo sam klawisz). Konflikty z innymi skrótami i skrótami wbudowanymi są zgłaszane i nie zapisywane.
 */
const KeysTable: React.FC<{ commands: MenuCommand[] }> = ({ commands }) => {
  useSettings();
  const [capturing, setCapturing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>('');
  const [q, setQ] = useState('');
  const editable = commands.filter((cmd) => !cmd.builtin);

  const conflict = (combo: string, selfId: string): string | null => {
    const fixed = FIXED_SHORTCUTS.find((f) => f.combo === combo);
    if (fixed) return `jest wbudowany (nie można go zmienić): ${fixed.name}`;
    const cmd = editable.find((cmd) => cmd.id !== selfId && commandKey(cmd.id) === combo);
    if (cmd) return `jest już przypisany: ${cmd.group} › ${cmd.name}`;
    return null;
  };
  const write = (id: string, combo: string, defCombo: string) => {
    const next = { ...settings.get().shortcuts };
    if (combo === defCombo) delete next[id];
    else next[id] = combo;
    settings.set({ shortcuts: next });
  };
  const assign = (id: string, defCombo: string, combo: string) => {
    if (!comboAllowed(combo)) {
      setMsg(`${formatCombo(combo)}: ten klawisz wymaga Ctrl lub Alt`);
      return;
    }
    const why = conflict(combo, id);
    if (why) {
      setMsg(`${formatCombo(combo)} ${why}`);
      return;
    }
    write(id, combo, defCombo);
    setMsg('');
    setCapturing(null);
  };

  const needle = q.trim().toLowerCase();
  const match = (name: string, group: string) => !needle || name.toLowerCase().includes(needle) || group.toLowerCase().includes(needle);
  const groups: string[] = [];
  for (const cmd of editable) if (!groups.includes(cmd.group)) groups.push(cmd.group);

  const row = (id: string, name: string, defCombo: string, disabled?: boolean) => {
    const combo = commandKey(id);
    return (
      <KeyRow
        key={id}
        id={id}
        name={name}
        combo={combo}
        defCombo={defCombo}
        capturing={capturing === id}
        disabled={disabled}
        onStart={() => {
          setCapturing(id);
          setMsg('');
        }}
        onStop={() => setCapturing((c) => (c === id ? null : c))}
        onAssign={(c) => assign(id, defCombo, c)}
        onClear={() => {
          write(id, '', defCombo);
          setCapturing(null);
          setMsg('');
        }}
      />
    );
  };
  const heading = (t: string) => <div className="pt-3 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[color:var(--h-888888,#888888)]">{t}</div>;

  return (
    <div data-testid="keys-table">
      <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] pb-2 leading-snug">
        Kliknij pole i naciśnij kombinację klawiszy, np. Ctrl+Shift+K lub Alt+F2 (albo sam klawisz). Backspace lub × usuwa skrót, Esc anuluje. Zmiany działają od razu i są widoczne w menu oraz w podpowiedziach.
      </div>
      <input
        data-testid="keys-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Szukaj polecenia…"
        className={`${inputCls} w-full mb-1`}
      />
      {groups.map((g) => {
        const list = editable.filter((cmd) => cmd.group === g && match(cmd.name, g));
        if (!list.length) return null;
        return (
          <React.Fragment key={g}>
            {heading(g)}
            {list.map((cmd) => row(cmd.id, cmd.name, DEFAULT_COMMAND_KEYS[cmd.id] ?? '', cmd.disabled))}
          </React.Fragment>
        );
      })}
      {needle && !groups.some((g) => editable.some((cmd) => cmd.group === g && match(cmd.name, g))) && <div className="py-4 text-[color:var(--h-888888,#888888)]">Nic nie pasuje do „{q}”.</div>}
      {(!needle || 'wbudowane'.includes(needle)) && (
        <details className="pt-3">
          <summary className="cursor-pointer text-[10.5px] font-semibold uppercase tracking-wide text-[color:var(--h-888888,#888888)]">Skróty wbudowane (stałe)</summary>
          <div className="grid grid-cols-2 gap-x-6 pt-1" data-testid="keys-fixed">
            {FIXED_SHORTCUTS.map((f) => (
              <div key={f.combo} className="flex items-center justify-between py-0.5 border-b border-[color:var(--h-2a2a2a,#2a2a2a)]">
                <span className="text-[color:var(--h-aaaaaa,#aaaaaa)] truncate pr-2">{f.name}</span>
                <span className="text-[color:var(--h-cccccc,#cccccc)] shrink-0">{formatCombo(f.combo)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      <div className="flex items-center justify-between pt-3 sticky bottom-0 bg-[color:var(--h-1e1e1e,#1e1e1e)] pb-1">
        <span data-testid="keys-msg" className="text-[color:var(--c-err,#ff8a80)] text-[11px] pr-2">
          {msg}
        </span>
        <button
          type="button"
          data-testid="keys-reset"
          onClick={() => {
            settings.set({ shortcuts: {} });
            setMsg('');
          }}
          className="px-3 py-1 shrink-0 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer"
        >
          Przywróć domyślne skróty
        </button>
      </div>
    </div>
  );
};


interface Props {
  onClose: () => void;
  initialCat?: Cat;
  /** polecenia z menu, którym można przypisać skróty */
  commands?: MenuCommand[];
}

/** Edycja > Ustawienia…: wszystkie zmiany działają od razu i są zapamiętywane między sesjami. */
export const SettingsDialog: React.FC<Props> = ({ onClose, initialCat = 'look', commands = [] }) => {
  const [cat, setCat] = useState<Cat>(initialCat);
  const c = useSettings();
  const [confirmReset, setConfirmReset] = useState(false);
  const [ioMsg, setIoMsg] = useState<{ text: string; reload?: boolean; err?: boolean } | null>(null);
  const SETTINGS_FILTERS = [{ name: 'Ustawienia programu (*.json)', extensions: ['json'] }];
  const exportSettings = async () => {
    try {
      await persist.flush();
      const json = JSON.stringify(persist.snapshot(), null, 2);
      const ref = await saveFile(new TextEncoder().encode(json), 'ustawienia.json', SETTINGS_FILTERS, null, true);
      if (ref) setIoMsg({ text: 'Zapisano ustawienia do pliku.' });
    } catch (e: any) {
      setIoMsg({ text: `Nie udało się zapisać: ${e?.message ?? e}`, err: true });
    }
  };
  const importSettings = async () => {
    try {
      const f = (await openFiles(SETTINGS_FILTERS, false))[0];
      if (!f) return;
      const obj = JSON.parse(new TextDecoder().decode(f.data));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).some((k) => k.startsWith('zero.'))) throw new Error('to nie jest plik ustawień programu');
      persist.restore(obj);
      await persist.flush();
      settings.reload();
      setIoMsg({ text: 'Wczytano ustawienia. Lista ostatnich plików pojawi się po ponownym uruchomieniu programu.', reload: true });
    } catch (e: any) {
      setIoMsg({ text: `Nie udało się wczytać: ${e?.message ?? e}`, err: true });
    }
  };

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'settings-dialog')) return;
      // podczas nagrywania skrótu Esc tylko anuluje nagrywanie
      if ((document.activeElement as HTMLElement | null)?.dataset?.capturing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <DialogWindow
      width={780}
      testId="settings-dialog"
      onClose={onClose}
      title={
        <>
          <Settings2 size={13} className="text-[color:var(--h-007acc,#007acc)]" />
          Ustawienia
        </>
      }
    >
      <div className="flex" style={{ height: 'min(540px, calc(100vh - 140px))' }}>
        <nav className="w-44 shrink-0 border-r border-[color:var(--h-2f2f2f,#2f2f2f)] bg-[color:var(--h-232324,#232324)] py-2">
          {CATS.map((k) => (
            <button
              key={k.id}
              type="button"
              data-testid={`set-cat-${k.id}`}
              onClick={() => setCat(k.id)}
              className={`w-full text-left px-4 py-2 text-xs cursor-pointer ${cat === k.id ? 'bg-[color:var(--h-094771,#094771)] text-white' : 'text-[color:var(--h-bbbbbb,#bbbbbb)] hover:bg-[color:var(--h-2d2d2e,#2d2d2e)]'}`}
            >
              {k.label}
            </button>
          ))}
        </nav>
        <div className="flex-1 min-w-0 overflow-y-auto px-5 py-3" data-testid={`set-page-${cat}`}>
          {cat === 'look' && <ThemeRows />}
          {cat === 'general' && (
            <>
              <Choice
                k="startupMode"
                label="Po uruchomieniu programu"
                hint="„Pusty ekran” pokazuje ostatnio otwarte arkusze, bez tworzenia nowego pliku. Zmiana działa od następnego uruchomienia."
                options={[
                  { value: 'new', label: 'Utwórz nowy arkusz' },
                  { value: 'empty', label: 'Pusty ekran' },
                ]}
              />
              <Toggle k="grid" label="Siatka na arkuszu" />
              <Toggle k="optionsBar" label="Pasek opcji" />
              <Toggle k="statusBar" label="Pasek statusu" />
              <NumberRow k="zoomStep" label="Krok powiększenia Powiększ / Zmniejsz" min={1} max={100} unit="%" />
              <NumberRow k="wheelZoomStep" label="Krok powiększenia Ctrl + kółko" min={1} max={100} unit="%" />
            </>
          )}
          {cat === 'keys' && <KeysTable commands={commands} />}
        </div>
      </div>
      {ioMsg && (
        <div data-testid="settings-io-msg" className={`px-4 py-1.5 border-t border-[color:var(--h-2f2f2f,#2f2f2f)] text-xs flex items-center gap-3 ${ioMsg.err ? 'text-[color:var(--c-err,#ffb4a9)]' : 'text-[color:var(--h-cccccc,#cccccc)]'}`}>
          <span className="flex-1">{ioMsg.text}</span>
          {ioMsg.reload && (
            <button type="button" data-testid="settings-reload" onClick={() => window.location.reload()} className="px-2.5 py-1 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded cursor-pointer shrink-0" title="Niezapisane zmiany w otwartych dokumentach zostaną utracone">
              Uruchom ponownie teraz
            </button>
          )}
        </div>
      )}
      <div className="flex items-center justify-between px-4 py-2.5 border-t border-[color:var(--h-2f2f2f,#2f2f2f)] shrink-0">
        {confirmReset ? (
          <span className="flex items-center gap-2 text-[color:var(--c-err,#ffb4a9)]">
            Przywrócić wszystkie ustawienia?
            <button
              type="button"
              data-testid="settings-reset-yes"
              onClick={() => {
                settings.reset();
                setConfirmReset(false);
              }}
              className="px-2.5 py-1 bg-[#8a2a2a] hover:bg-[#a63333] rounded text-[color:var(--t-white,#fff)] cursor-pointer"
            >
              Tak
            </button>
            <button type="button" onClick={() => setConfirmReset(false)} className="px-2.5 py-1 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Nie
            </button>
          </span>
        ) : (
<span className="flex items-center gap-2">
            <button type="button" data-testid="settings-export" onClick={() => void exportSettings()} title="Zapisz wszystkie ustawienia (skróty, wygląd, ostatnie pliki) do pliku" className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Eksportuj…
            </button>
            <button type="button" data-testid="settings-import" onClick={() => void importSettings()} title="Wczytaj ustawienia z pliku zapisanego przez „Eksportuj”" className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Importuj…
            </button>
                      <button type="button" data-testid="settings-reset" onClick={() => setConfirmReset(true)} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
            Przywróć wszystko do domyślnych
          </button>
          </span>
        )}
        <button type="button" data-testid="settings-close" onClick={onClose} className="px-5 py-1.5 bg-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-006bb3,#006bb3)] text-white rounded text-xs font-medium cursor-pointer">
          Zamknij
        </button>
      </div>
    </DialogWindow>
  );
};
