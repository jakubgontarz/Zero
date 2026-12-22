/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Główny komponent programu: zarządza zakładkami arkuszy, plikami (otwieranie, zapis, zamykanie), skrótami klawiszowymi
 * i składa interfejs z pasków i obszaru arkusza.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Info } from 'lucide-react';
import { FILE_EXT, FILE_FILTERS, MARGIN_PRESETS, MM, PAGE_GAP, Worksheet, fitMargins, geometry, sheetPages, type Margins, type SheetOptions, type SheetViewMode } from './core/Worksheet.ts';
import { TitleBar } from './components/TitleBar.tsx';
import { MenuBar, type MenuDef } from './components/MenuBar.tsx';
import { ToolOptionsBar } from './components/ToolOptionsBar.tsx';
import { SheetView, SHEET_PAD, type SheetScroll, type SheetHandle } from './components/SheetView.tsx';
import { StatusBar, ZOOM_MAX, ZOOM_MIN } from './components/StatusBar.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { AboutDialog } from './components/AboutDialog.tsx';
import { FunctionsDialog } from './components/FunctionsDialog.tsx';
import { SettingsDialog } from './components/SettingsDialog.tsx';
import { MarginsDialog } from './components/MarginsDialog.tsx';
import { SheetPropsDialog } from './components/SheetPropsDialog.tsx';
import { UnsavedDialog, MissingFileDialog, type UnsavedAnswer, type MissingAnswer } from './components/AskDialogs.tsx';
import { CommandSearch, type SearchItem } from './components/CommandSearch.tsx';
import { DropOverlay } from './components/DropOverlay.tsx';
import { buildDocumentMenu, buildEditMenu, buildFileMenu, buildHelpMenu, buildViewMenu } from './components/menus.ts';
import { appWindow, canWriteInPlace, FileRef, fsErrorKind, isTauri, launchFiles, onOpenFilesRequest, openFiles, OpenedFile, pickFileNear, printHtml, readRef, saveFile } from './platform/index.ts';
import { saveWindowStateNow } from './platform/windowState.ts';
import { recents, RecentItem } from './core/Recent.ts';
import { settings, useSettings } from './core/Settings.ts';
import { collectMenuCommands, commandKey, comboFromEvent, withShortcutHints, type MenuCommand } from './core/Keys.ts';
import { collectDropItems, dragHasFiles } from './core/DropFiles.ts';
import { dialogStack } from './core/dialogStack.ts';
import { sheetToHtml } from './core/PrintSheet.ts';
import { APP_INFO } from './core/AppInfo.ts';

/** Zakładka arkusza. */
interface DocumentTab {
  id: string;
  title: string;
  sheet: Worksheet;
  /** Plik, z którego arkusz pochodzi albo w którym został zapisany (brak = jeszcze nie zapisany) */
  file?: FileRef | null;
  /** Stan historii w chwili ostatniego zapisu (do wykrywania niezapisanych zmian) */
  savedMark: number;
  savedAt?: number | null;
  fileSize?: number | null;
}

/** Czy arkusz ma zmiany od ostatniego zapisu. */
const tabDirty = (t: DocumentTab): boolean => t.sheet.mark() !== t.savedMark;

/** Nazwa pliku bez znaków niedozwolonych w systemie plików. */
const safeFileName = (n: string): string => n.replace(/[\\/:*?"<>|]/g, '_').trim() || 'bez-tytulu';

/** Powiększenie arkusza w jednej zakładce (przewijanie jest w `scrollRef`, bo jego zmiany nie wymagają renderowania). */
type Views = Record<string, number>;

const TOAST_MS = 2500;
const TOAST_FADE_MS = 900;
const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** Korzeń aplikacji: renderuje cały interfejs i przechowuje jego stan. */
export default function App() {
  const cfg = useSettings();
  const [tabs, setTabs] = useState<DocumentTab[]>(() => {
    if (settings.get().startupMode === 'empty') return [];
    const s = new Worksheet('arkusz1');
    return [{ id: 'tab_1', title: 'arkusz1', sheet: s, file: null, savedMark: s.mark() }];
  });
  const [activeTabId, setActiveTabIdRaw] = useState<string>(() => (settings.get().startupMode === 'empty' ? '' : 'tab_1'));
  /** Ekran powitalny pokazany przy otwartych zakładkach (kliknięcie ikony programu): arkusze zostają otwarte, ale żaden nie jest aktywny. */
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const setActiveTabId = useCallback((id: string) => {
    setWelcomeOpen(false);
    setActiveTabIdRaw(id);
  }, []);
  const [views, setViews] = useState<Views>({});
  /** widok arkusza w każdej zakładce: strona (domyślnie) albo szkic */
  const [viewModes, setViewModes] = useState<Record<string, SheetViewMode>>({});
  const [marginsOpen, setMarginsOpen] = useState(false);
  /** Wersja danych arkusza: zmiana wymusza ponowne narysowanie po operacjach na modelu (zmiana, cofnij, ponów). */
  const [, setRevision] = useState(0);
  const bump = useCallback(() => setRevision((r) => r + 1), []);
  /** Zmienia się po cofnięciu/ponowieniu (widok arkusza kończy wtedy edycję pola). */
  const [epoch, setEpoch] = useState(0);
  const sheetViewRef = useRef<SheetHandle>(null);
  /** pole edytowane w arkuszu (ustawienia czcionki i dokładności dotyczą wtedy tylko jego) */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const tabsRef = useRef<DocumentTab[]>([]);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const activeTab: DocumentTab | undefined = welcomeOpen ? undefined : tabs.find((t) => t.id === activeTabId) || tabs[0];
  const sheet = activeTab?.sheet;
  const zoom = activeTab ? views[activeTab.id] ?? 1 : 1;
  const viewMode: SheetViewMode = activeTab ? viewModes[activeTab.id] ?? 'page' : 'page';
  const scrollRef = useRef<Record<string, SheetScroll>>({});
  const viewWidthRef = useRef(800);

  // ---- Okna dialogowe i komunikaty ----
  const [aboutOpen, setAboutOpen] = useState(false);
  const [functionsOpen, setFunctionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [unsavedDlg, setUnsavedDlg] = useState<{ names: string[]; action: 'close' | 'exit'; resolve: (a: UnsavedAnswer) => void } | null>(null);
  const [missingRecent, setMissingRecent] = useState<RecentItem | null>(null);
  const [recentList, setRecentList] = useState<RecentItem[]>(() => recents.list());
  useEffect(() => recents.subscribe(() => setRecentList(recents.list())), []);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastFading, setToastFading] = useState(false);
  const [toastSeq, setToastSeq] = useState(0);
  const toastMsRef = useRef(TOAST_MS);
  const showToast = useCallback((msg: string, ms = TOAST_MS) => {
    toastMsRef.current = ms;
    setToastFading(false);
    setToastMessage(msg);
    setToastSeq((n) => n + 1);
  }, []);
  // Komunikat trzyma się przez `ms`, potem powoli zanika (TOAST_FADE_MS) i dopiero wtedy znika z drzewa
  useEffect(() => {
    if (!toastMessage) return;
    const t1 = setTimeout(() => setToastFading(true), toastMsRef.current);
    const t2 = setTimeout(() => setToastMessage(null), toastMsRef.current + TOAST_FADE_MS);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [toastMessage, toastSeq]);

  /** Trwa pytanie o zapis albo zamykanie: kolejne próby zamknięcia są ignorowane. */
  const closingRef = useRef(false);
  /** Program się zamyka: `beforeunload` nie pyta już o niezapisane zmiany. */
  const exitingRef = useRef(false);
  const tabSeq = useRef(0);

  // ---------------------------------------------------------------------------------------------
  // Widok: powiększenie
  // ---------------------------------------------------------------------------------------------
  const setZoom = useCallback((z: number) => {
    const id = activeTabIdRef.current;
    if (!id) return;
    setViews((v) => ({ ...v, [id]: clampZoom(z) }));
  }, []);
  const viewZoomIn = () => setZoom(zoom + cfg.zoomStep / 100);
  const viewZoomOut = () => setZoom(zoom - cfg.zoomStep / 100);
  const viewActualSize = () => setZoom(1);
  const viewFitWidth = () => {
    if (!sheet) return;
    setZoom((viewWidthRef.current - 2 * SHEET_PAD) / geometry(sheet.data, viewMode).totalW);
  };
  const onViewWidth = useCallback((w: number) => {
    viewWidthRef.current = w;
  }, []);

  // ---------------------------------------------------------------------------------------------
  // Zakładki
  // ---------------------------------------------------------------------------------------------
  /** Dodaje gotowy arkusz jako nową zakładkę i ją uaktywnia. */
  const addTab = (s: Worksheet, title: string, file: FileRef | null, extra?: { size?: number | null; savedAt?: number | null }) => {
    const tab: DocumentTab = {
      id: `tab_${Date.now()}_${tabSeq.current++}`,
      title,
      sheet: s,
      file,
      savedMark: s.mark(),
      savedAt: extra?.savedAt ?? null,
      fileSize: extra?.size ?? null,
    };
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    bump();
    return tab;
  };

  const handleNew = () => {
    // numer pierwszej wolnej nazwy „arkuszN”
    const used = new Set(tabsRef.current.map((t) => t.title));
    let n = tabsRef.current.length + 1;
    while (used.has(`arkusz${n}`)) n++;
    addTab(new Worksheet(`arkusz${n}`), `arkusz${n}`, null);
  };

  const handleSelectTab = (id: string) => {
    setActiveTabId(id);
    bump();
  };

  /** Ikona programu w pasku tytułu: ekran powitalny bez zamykania arkuszy (zakładki zostają na pasku). */
  const goToWelcome = () => {
    if (!activeTab) return;
    setWelcomeOpen(true);
    bump();
  };

  const handleCloseTab = (id: string) => {
    const remaining = tabsRef.current.filter((t) => t.id !== id);
    setTabs(remaining);
    delete scrollRef.current[id];
    setViews((v) => {
      const next = { ...v };
      delete next[id];
      return next;
    });
    if (activeTabIdRef.current === id) setActiveTabIdRaw(remaining[0]?.id ?? ''); // bez gaszenia ekranu powitalnego
    bump();
  };

  // ---------------------------------------------------------------------------------------------
  // Plik: otwieranie, zapis, zamykanie. Te same reguły w przeglądarce i w Tauri, różnice kryje `platform`.
  // ---------------------------------------------------------------------------------------------
  /** Otwiera wczytany plik arkusza w nowej zakładce (ten sam plik otwarty drugi raz tylko uaktywnia zakładkę). */
  const openFileData = async (f: OpenedFile): Promise<boolean> => {
    const name = f.ref.name;
    if (f.ref.path) {
      const existing = tabsRef.current.find((t) => t.file?.path === f.ref.path);
      if (existing) {
        setActiveTabId(existing.id);
        bump();
        return true;
      }
    }
    const base = name.replace(/\.[^/.]+$/, '');
    const s = Worksheet.parse(base, new TextDecoder().decode(f.data));
    if (!s) {
      showToast(`Nie udało się otworzyć „${name}” (plik uszkodzony lub w nieobsługiwanym formacie)`);
      return false;
    }
    addTab(s, base, f.ref, { size: f.data.length, savedAt: f.modified ?? null });
    void recents.add(f.ref);
    return true;
  };
  const openFileDataRef = useRef(openFileData);
  openFileDataRef.current = openFileData;

  const handleOpen = async () => {
    try {
      const files = await openFiles(FILE_FILTERS, true);
      for (const f of files) await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się otworzyć pliku: ${e?.message ?? e}`);
    }
  };

  const handleOpenRecent = async (item: RecentItem) => {
    try {
      const ref = await recents.resolve(item);
      let f: OpenedFile | null = null;
      try {
        f = ref ? await readRef(ref) : null;
      } catch (err: any) {
        if (!(isTauri() && item.path)) throw err;
        const kind = fsErrorKind(err);
        if (kind === 'forbidden') {
          // Ścieżka poza zakresem `fs` (stały `fs:scope` w capabilities usuwa ten przypadek). Ostatnia deska ratunku:
          // okno wyboru, które dopisuje plik do zakresu na czas sesji.
          showToast(`Brak dostępu do „${item.name}”: dodaj stały zakres fs w capabilities. Wskaż plik, aby go teraz otworzyć.`);
          f = await pickFileNear(item.path, FILE_FILTERS);
          if (!f) return;
        } else if (kind === 'notfound') {
          setMissingRecent(item);
          return;
        } else throw err;
      }
      if (!f) {
        setMissingRecent(item);
        return;
      }
      await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się otworzyć pliku: ${e?.message ?? e}`);
    }
  };

  const answerMissing = async (a: MissingAnswer) => {
    const item = missingRecent;
    setMissingRecent(null);
    if (!item || a === 'cancel') return;
    if (a === 'remove') {
      recents.remove(item.id);
      return;
    }
    try {
      const f = isTauri() ? await pickFileNear(item.path ?? item.name, FILE_FILTERS) : (await openFiles(FILE_FILTERS, false))[0] ?? null;
      if (!f) return; // anulowano: nic nie robimy
      recents.remove(item.id);
      await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się otworzyć pliku: ${e?.message ?? e}`);
    }
  };

  /** Zapisuje arkusz do pliku. `forceAsk` = „Zapisz jako”. Zwraca false po anulowaniu albo błędzie. */
  const saveTab = async (tab: DocumentTab, forceAsk = false): Promise<boolean> => {
    try {
      // Okno „Zapisz jako” pokazuje się PRZED kodowaniem (saveFile woła dostawcę danych dopiero po wyborze miejsca).
      const enc: { bytes: Uint8Array | null; mark: number } = { bytes: null, mark: 0 };
      const ref = await saveFile(
        async () => {
          // stan zapisywanego arkusza zapamiętujemy tuż przed kodowaniem: zmiany zrobione w jego trakcie zostają „niezapisane”
          enc.mark = tab.sheet.mark();
          enc.bytes = new TextEncoder().encode(tab.sheet.serialize());
          return enc.bytes;
        },
        `${safeFileName(tab.title)}.${FILE_EXT}`,
        FILE_FILTERS,
        tab.file ?? null,
        forceAsk || !canWriteInPlace(tab.file)
      );
      if (!ref || !enc.bytes) return false;
      tab.file = ref;
      tab.title = ref.name.replace(/\.[^/.]+$/, '');
      tab.sheet.title = tab.title;
      tab.savedMark = enc.mark;
      tab.savedAt = Date.now();
      tab.fileSize = enc.bytes.length;
      void recents.add(ref);
      bump();
      return true;
    } catch (e: any) {
      showToast(`Nie udało się zapisać pliku: ${e?.message ?? e}`);
      return false;
    }
  };

  const activeTabNow = () => tabsRef.current.find((x) => x.id === activeTabIdRef.current);
  const handleSave = () => {
    const t = activeTabNow();
    if (t) void saveTab(t);
  };
  const handleSaveAs = () => {
    const t = activeTabNow();
    if (t) void saveTab(t, true);
  };
  const handleSaveAll = async () => {
    for (const t of tabsRef.current) {
      if (!tabDirty(t)) continue;
      if (!(await saveTab(t))) return;
    }
  };

  const askUnsaved = (names: string[], action: 'close' | 'exit') => new Promise<UnsavedAnswer>((resolve) => setUnsavedDlg({ names, action, resolve }));

  /**
   * Pyta o zapis zmian w podanych arkuszach i w razie zgody zapisuje je.
   * Zwraca true, gdy można je zamknąć (zapisane albo odrzucone), false po anulowaniu.
   */
  const resolveUnsaved = async (list: DocumentTab[], action: 'close' | 'exit'): Promise<boolean> => {
    const dirty = list.filter(tabDirty);
    if (!dirty.length) return true;
    const ans = await askUnsaved(dirty.map((t) => t.title), action);
    if (ans === 'cancel') return false;
    if (ans === 'discard') return true;
    for (const t of dirty) {
      // arkusz bez pliku zapisze się przez okno „Zapisz jako”: pokaż go, żeby było wiadomo, o który chodzi
      if (!t.file) setActiveTabId(t.id);
      if (!(await saveTab(t))) return false;
    }
    return true;
  };

  const requestCloseTab = async (id: string) => {
    if (closingRef.current) return;
    closingRef.current = true;
    try {
      const t = tabsRef.current.find((x) => x.id === id);
      if (!t) return;
      if (!(await resolveUnsaved([t], 'close'))) return;
      handleCloseTab(id);
    } finally {
      closingRef.current = false;
    }
  };

  const requestCloseAll = async (): Promise<boolean> => {
    if (closingRef.current) return false;
    closingRef.current = true;
    try {
      if (!(await resolveUnsaved(tabsRef.current, 'close'))) return false;
      setTabs([]);
      setViews({});
      scrollRef.current = {};
      setActiveTabId('');
      bump();
      return true;
    } finally {
      closingRef.current = false;
    }
  };

  const requestExit = async () => {
    if (closingRef.current) return;
    closingRef.current = true;
    try {
      if (!(await resolveUnsaved(tabsRef.current, 'exit'))) return;
      exitingRef.current = true;
      if (appWindow.isNative()) {
        await saveWindowStateNow();
        await appWindow.destroy();
      } else {
        window.close();
        // przeglądarka zwykle nie pozwala zamknąć karty, której nie otworzył skrypt
        setTimeout(() => {
          exitingRef.current = false;
          showToast('Przeglądarka nie pozwala programowi zamknąć tej karty. Zamknij ją ręcznie.');
        }, 300);
      }
    } finally {
      closingRef.current = false;
    }
  };

  const handlePrint = () => {
    const inner = sheetViewRef.current?.printHtml();
    if (!sheet || !inner) return;
    void printHtml(sheetToHtml(sheet.title, sheet.data.page, inner, sheetViewRef.current?.pageCount() ?? sheetPages(sheet.data), sheet.data.page.height + PAGE_GAP)).catch((e) => showToast(`Nie udało się wydrukować: ${e?.message ?? e}`));
  };

  /** Najnowsze działania menu „Plik” dla obsługi klawiatury i zdarzeń okna. */
  const fileActRef = useRef<Record<string, () => void>>({});
  fileActRef.current = {
    newDoc: handleNew,
    open: () => void handleOpen(),
    save: handleSave,
    saveAs: handleSaveAs,
    saveAll: () => void handleSaveAll(),
    print: handlePrint,
    properties: () => activeTab && setPropsOpen(true),
    close: () => void requestCloseTab(activeTabIdRef.current),
    closeAll: () => void requestCloseAll(),
    exit: () => void requestExit(),
  };

  // Tytuł okna: nazwa arkusza, gwiazdka przy niezapisanych zmianach
  const docWindowTitle = activeTab ? `${tabDirty(activeTab) ? '* ' : ''}${activeTab.title} – ${APP_INFO.name}` : APP_INFO.name;
  useEffect(() => {
    document.title = docWindowTitle;
  }, [docWindowTitle]);

  // Zamknięcie okna programu (krzyżyk, Alt+F4) i odświeżenie / zamknięcie karty: pytanie o niezapisane zmiany
  useEffect(() => appWindow.onCloseRequested(() => fileActRef.current.exit()), []);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (exitingRef.current) return;
      if (tabsRef.current.some(tabDirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  // Pliki, którymi uruchomiono program (podwójne kliknięcie w Eksploratorze), oraz pliki z kolejnych uruchomień
  // (wtyczka single-instance przysyła je do działającego okna).
  /** Do czasu sprawdzenia, czy program uruchomiono z plikiem, pokazujemy samo tło (bez pustego arkusza). */
  const [launchPending, setLaunchPending] = useState(() => isTauri());
  useEffect(() => {
    void launchFiles()
      .then(async (files) => {
        if (!files.length) return;
        let opened = 0;
        for (const f of files) if (await openFileDataRef.current(f)) opened++;
        // start z pliku: domyślny pusty arkusz z ustawień startowych jest pomijany
        if (opened) setTabs((prev) => prev.filter((t) => !(t.id === 'tab_1' && !t.file && prev.length > 1 && !tabDirty(t))));
      })
      .finally(() => setLaunchPending(false));
    return onOpenFilesRequest((files) => void (async () => { for (const f of files) await openFileDataRef.current(f); })());
  }, []);

  // ---- Upuszczanie plików z Eksploratora na okno ----
  const openDropped = async (items: ReturnType<typeof collectDropItems>) => {
    const ext = new RegExp(`\\.${FILE_EXT}$`, 'i');
    const bad = items.filter((i) => !ext.test(i.file.name));
    for (const p of items.filter((i) => ext.test(i.file.name))) {
      try {
        const data = new Uint8Array(await p.file.arrayBuffer());
        let handle: any = null;
        try {
          handle = p.handle ? await p.handle : null;
        } catch {
          handle = null;
        }
        const ref: FileRef = handle?.kind === 'file' ? { name: p.file.name, handle } : { name: p.file.name };
        await openFileDataRef.current({ ref, data, modified: p.file.lastModified });
      } catch (e: any) {
        showToast(`Nie udało się otworzyć „${p.file.name}”: ${e?.message ?? e}`);
      }
    }
    if (bad.length) showToast(`Nieobsługiwany typ pliku: ${bad.slice(0, 3).map((b) => b.file.name).join(', ')}${bad.length > 3 ? '…' : ''}`, 3500);
  };
  const openDroppedRef = useRef(openDropped);
  openDroppedRef.current = openDropped;
  useEffect(() => {
    let depth = 0;
    const blocked = () => dialogStack.top() !== null; // przy otwartym oknie dialogowym upuszczanie jest wyłączone
    const onEnter = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth++;
      if (!blocked()) setDragActive(true);
    };
    const onOver = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault(); // bez tego przeglądarka otworzyłaby plik w oknie zamiast go upuścić
      e.dataTransfer!.dropEffect = blocked() ? 'none' : 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth = 0;
      setDragActive(false);
      if (blocked()) return;
      const items = collectDropItems(e.dataTransfer!);
      if (items.length) void openDroppedRef.current(items);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // ---------------------------------------------------------------------------------------------
  // Edycja arkusza
  // ---------------------------------------------------------------------------------------------
  const undo = () => {
    if (sheet?.undo()) (bump(), setEpoch((n) => n + 1));
  };
  const redo = () => {
    if (sheet?.redo()) (bump(), setEpoch((n) => n + 1));
  };
  const editingRegion = sheet && editingId ? sheet.data.regions.find((r) => r.id === editingId) : undefined;
  /** Pola, których dotyczy pasek formatu: edytowane albo zaznaczone (gdy brak – domyślne ustawienia arkusza). */
  const targetIds = editingId ? [editingId] : selectedIds;
  const targets = sheet ? sheet.data.regions.filter((r) => targetIds.includes(r.id)) : [];
  const targetRegion = targets.find((r) => r.kind === 'math') ?? targets[0];
  /** Czcionka, dokładność i zapis liczb: dla edytowanego/zaznaczonych pól, a gdy żadne nie jest wybrane – domyślne ustawienia arkusza. */
  const changeOptions = (patch: Partial<SheetOptions>, label: string) => {
    if (!sheet) return;
    if (targets.length) {
      const ids = targets.map((r) => r.id);
      const changed = sheet.commit(`${label} (pole)`, (d) => {
        for (const r of d.regions) {
          if (!ids.includes(r.id)) continue;
          if (patch.fontSize !== undefined) r.fontSize = patch.fontSize;
          if (r.kind !== 'math') continue;
          if (patch.precision !== undefined) r.precision = patch.precision;
          if (patch.notation !== undefined) r.notation = patch.notation;
          if (patch.zeros !== undefined) r.zeros = patch.zeros;
        }
      });
      if (changed) bump();
      return;
    }
    if (sheet.commit(label, (d) => Object.assign(d.options, patch))) bump();
  };
  const resetFieldFormat = () => {
    if (!sheet || !targets.length) return;
    const ids = targets.map((r) => r.id);
    if (sheet.commit('Formatowanie pola: domyślne', (d) => d.regions.forEach((r) => ids.includes(r.id) && ((r.fontSize = null), (r.precision = null), (r.notation = null), (r.zeros = null))))) bump();
  };
  const setViewMode = (v: SheetViewMode) => {
    const id = activeTabIdRef.current;
    if (id) setViewModes((m) => ({ ...m, [id]: v }));
  };
  const setMargins = (m: Margins) => {
    if (sheet?.commit('Marginesy', (d) => {
      d.margins = { ...m };
      fitMargins(d);
    })) bump();
    setMarginsOpen(false);
  };
  const setGridMm = (mm: number) => {
    if (!sheet || sheet.data.gridMm === mm) return;
    // pola zostają w tych samych miejscach, ale przyciągają się do nowej siatki
    const g = mm * MM;
    if (sheet.commit('Gęstość siatki', (d) => {
      d.gridMm = mm;
      d.regions.forEach((r) => {
        r.x = Math.round(r.x / g) * g;
        r.y = Math.round(r.y / g) * g;
      });
    })) bump();
  };
  const changePage = (width: number, height: number) => {
    if (sheet?.commit('Rozmiar strony', (d) => {
      d.page = { width, height };
      fitMargins(d);
    })) bump();
    setPropsOpen(false);
  };

  // ---------------------------------------------------------------------------------------------
  // Menu
  // ---------------------------------------------------------------------------------------------
  const fileMenu = buildFileMenu(
    { hasDoc: !!activeTab, dirtyCount: tabs.filter(tabDirty).length, recents: recentList, canExit: appWindow.isNative() },
    {
      newDoc: handleNew,
      open: () => void handleOpen(),
      openRecent: (r) => void handleOpenRecent(r),
      clearRecent: () => recents.clear(),
      save: handleSave,
      saveAs: handleSaveAs,
      saveAll: () => void handleSaveAll(),
      print: handlePrint,
      properties: () => setPropsOpen(true),
      close: () => void requestCloseTab(activeTabIdRef.current),
      closeAll: () => void requestCloseAll(),
      exit: () => void requestExit(),
    }
  );
  const editMenu = buildEditMenu(sheet ? { canUndo: sheet.canUndo(), canRedo: sheet.canRedo() } : null, {
    undo,
    redo,
    cut: () => sheetViewRef.current?.clip('cut'),
    copy: () => sheetViewRef.current?.clip('copy'),
    paste: () => sheetViewRef.current?.clip('paste'),
    openSearch: () => setSearchOpen(true),
    openSettings: () => setSettingsOpen(true),
  });
  const viewMenu = buildViewMenu(
    !!activeTab,
    { grid: cfg.grid, optionsBar: cfg.optionsBar, statusBar: cfg.statusBar },
    {
      zoomIn: viewZoomIn,
      zoomOut: viewZoomOut,
      actualSize: viewActualSize,
      fitWidth: viewFitWidth,
      toggleGrid: () => settings.set({ grid: !cfg.grid }),
      toggleOptionsBar: () => settings.set({ optionsBar: !cfg.optionsBar }),
      toggleStatusBar: () => settings.set({ statusBar: !cfg.statusBar }),
    }
  );
  const mg = sheet?.data.margins;
  const documentMenu = buildDocumentMenu(
    {
      hasDoc: !!activeTab,
      marginAll: mg && mg.top === mg.bottom && mg.top === mg.left && mg.top === mg.right ? mg.top : null,
      gridMm: sheet?.data.gridMm ?? 5,
      view: viewMode,
    },
    {
      setMargins: (mm) => setMargins({ top: mm, bottom: mm, left: mm, right: mm }),
      customMargins: () => setMarginsOpen(true),
      setGrid: setGridMm,
      setView: setViewMode,
    },
    MARGIN_PRESETS,
  );
  const helpMenu = buildHelpMenu({ about: () => setAboutOpen(true), functions: () => setFunctionsOpen(true) });

  /** Polecenia ze wszystkich menu (z aktualnym stanem), którym użytkownik może przypisać skrót. */
  const menuCommands: MenuCommand[] = [];
  collectMenuCommands('Plik', fileMenu, [], menuCommands);
  collectMenuCommands('Edycja', editMenu, [], menuCommands);
  collectMenuCommands('Widok', viewMenu, [], menuCommands);
  collectMenuCommands('Dokument', documentMenu, [], menuCommands);
  collectMenuCommands('Pomoc', helpMenu, [], menuCommands);
  const menuCommandsRef = useRef<MenuCommand[]>([]);
  menuCommandsRef.current = menuCommands;

  // do menu wchodzą aktualne skróty użytkownika jako podpowiedź po prawej stronie
  const menus: MenuDef[] = [
    { id: 'file', label: 'Plik', entries: withShortcutHints('Plik', fileMenu), minWidth: 260 },
    { id: 'edit', label: 'Edycja', entries: withShortcutHints('Edycja', editMenu), minWidth: 260 },
    { id: 'view', label: 'Widok', entries: withShortcutHints('Widok', viewMenu), minWidth: 260 },
    { id: 'document', label: 'Dokument', entries: withShortcutHints('Dokument', documentMenu), minWidth: 220 },
    { id: 'help', label: 'Pomoc', entries: withShortcutHints('Pomoc', helpMenu), minWidth: 200 },
  ];

  // ---------------------------------------------------------------------------------------------
  // Skróty klawiszowe
  // ---------------------------------------------------------------------------------------------
  const viewActRef = useRef({ viewZoomIn, viewZoomOut, viewActualSize, viewFitWidth, undo, redo });
  viewActRef.current = { viewZoomIn, viewZoomOut, viewActualSize, viewFitWidth, undo, redo };
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // klawisz obsłużony wcześniej (np. wpisywanie we wzorze)
      const activeEl = document.activeElement as HTMLElement | null;
      const fa = fileActRef.current;
      const mod = e.ctrlKey || e.metaKey;
      // Ctrl+F: zamiast paska wyszukiwania przeglądarki otwieramy wyszukiwarkę poleceń
      if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyF') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      // Alt+Enter: właściwości arkusza
      if (e.altKey && !mod && !e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
        fa.properties();
        return;
      }
      // Skróty poleceń ustawione przez użytkownika (z Ctrl albo Alt); wbudowane niżej mają pierwszeństwo, bo są zarezerwowane.
      const combo = comboFromEvent(e);
      const typing = activeEl?.tagName === 'TEXTAREA' || (activeEl?.tagName === 'INPUT' && ['text', 'search', 'number', 'password'].includes((activeEl as HTMLInputElement).type));
      const typingBackspace = combo?.endsWith('backspace') && typing;
      if (combo && !typingBackspace && (mod || e.altKey)) {
        const cmd = menuCommandsRef.current.find((c) => !c.builtin && commandKey(c.id) === combo);
        if (cmd) {
          e.preventDefault();
          if (!cmd.disabled) cmd.run();
          return;
        }
      }
      if (!mod) {
        // skróty bez modyfikatorów z menu ustawione przez użytkownika (nie w polach tekstowych)
        if (combo && !e.altKey && !typing) {
          const cmd = menuCommandsRef.current.find((c) => !c.builtin && commandKey(c.id) === combo);
          if (cmd) {
            e.preventDefault();
            if (!cmd.disabled) cmd.run();
          }
        }
        return;
      }
      // Plik: kody klawiszy zamiast znaków, bo Ctrl+Alt to na polskiej klawiaturze AltGr (Ctrl+Alt+S wysyła „ś”)
      const hasDoc = tabsRef.current.length > 0;
      if (e.code === 'KeyQ') {
        e.preventDefault();
        fa.exit();
      } else if (e.code === 'KeyN' && !e.altKey) {
        e.preventDefault();
        fa.newDoc();
      } else if (e.code === 'KeyO' && !e.altKey) {
        e.preventDefault();
        fa.open();
      } else if (!hasDoc) {
        return; // bez otwartych arkuszy działają tylko Nowy, Otwórz i Wyjdź
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        if (e.altKey) fa.saveAll();
        else if (e.shiftKey) fa.saveAs();
        else fa.save();
      } else if (e.code === 'KeyW') {
        e.preventDefault();
        if (e.altKey || e.shiftKey) fa.closeAll();
        else fa.close();
      } else if (e.code === 'KeyP' && !e.altKey) {
        e.preventDefault();
        fa.print();
      } else if ((e.code === 'KeyZ' || e.code === 'KeyY') && !typing) {
        // w polu tekstowym działa systemowe cofanie wpisywania
        e.preventDefault();
        if (activeEl?.tagName === 'SELECT' || (activeEl?.tagName === 'INPUT' && (activeEl as HTMLInputElement).type === 'range')) activeEl.blur();
        if (e.code === 'KeyY' || e.shiftKey) viewActRef.current.redo();
        else viewActRef.current.undo();
      } else if (e.key === '0') {
        e.preventDefault();
        viewActRef.current.viewActualSize();
      } else if (e.key === '9') {
        e.preventDefault();
        viewActRef.current.viewFitWidth();
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        viewActRef.current.viewZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        viewActRef.current.viewZoomOut();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ---------------------------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------------------------
  if (launchPending) return <div className="h-screen w-screen bg-[color:var(--h-1e1e1e,#1e1e1e)]" />;

  const titleBarTabs = tabs.map((t) => ({ id: t.id, title: t.title, dirty: tabDirty(t) }));
  const searchItems: SearchItem[] = menuCommands.map((c) => ({ id: 'cmd:' + c.id, name: c.name, hint: c.group, disabled: c.disabled, run: c.run }));

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[color:var(--h-1e1e1e,#1e1e1e)] text-[color:var(--h-dddddd,#dddddd)] font-sans">
      <TitleBar
        tabs={titleBarTabs}
        onHome={goToWelcome}
        onAbout={() => setAboutOpen(true)}
        activeTabId={activeTab ? activeTabId : ''}
        onSelectTab={handleSelectTab}
        onCloseTab={requestCloseTab}
        onNewTab={handleNew}
        onCloseWindow={() => void requestExit()}
      />

      <MenuBar menus={menus} />

      {activeTab && sheet && cfg.optionsBar && <ToolOptionsBar options={{ fontSize: targetRegion?.fontSize ?? sheet.data.options.fontSize, precision: targetRegion?.precision ?? sheet.data.options.precision, notation: targetRegion?.notation ?? sheet.data.options.notation, zeros: targetRegion?.zeros ?? sheet.data.options.zeros }} scopeField={targets.length > 0} scopeCount={targets.length} canReset={targets.some((r) => r.fontSize !== null || r.precision !== null || r.notation !== null || r.zeros !== null)} onReset={resetFieldFormat} onChange={changeOptions} onInsert={(k) => sheetViewRef.current?.typeKey(k)} onText={() => sheetViewRef.current?.newText()} onMath={() => sheetViewRef.current?.newMath()} onDone={() => sheetViewRef.current?.focus()} />}

      {activeTab && sheet ? (
        <div className="flex flex-1 min-h-0 overflow-hidden relative">
          {toastMessage && <Toast message={toastMessage} fading={toastFading} />}
          {/* key: każda zakładka ma własne przewijanie, więc przełączenie zakładki montuje widok od nowa */}
          <SheetView
            key={activeTab.id}
            ref={sheetViewRef}
            sheet={sheet}
            onChange={bump}
            epoch={epoch}
            onEditChange={setEditingId}
            onSelectChange={setSelectedIds}
            zoom={zoom}
            view={viewMode}
            gridVisible={cfg.grid}
            initialScroll={scrollRef.current[activeTab.id] ?? { left: 0, top: 0 }}
            onScroll={(s) => (scrollRef.current[activeTab.id] = s)}
            onZoom={setZoom}
            onViewWidth={onViewWidth}
            wheelZoomStep={cfg.wheelZoomStep}
          />
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 relative flex-col">
          {toastMessage && <Toast message={toastMessage} fading={toastFading} />}
          <WelcomeScreen
            recents={recentList}
            onNew={handleNew}
            onOpen={() => void handleOpen()}
            onOpenRecent={(r) => void handleOpenRecent(r)}
            onRemoveRecent={(r) => recents.remove(r.id)}
            onClearRecent={() => recents.clear()}
          />
        </div>
      )}

      {cfg.statusBar && (
        <StatusBar
          statusText={activeTab ? 'Kliknij arkusz = plusik (strzałki go przesuwają). Pisz: „:” definicja, „=” wynik, „/” ułamek, „^” potęga, „\\” pierwiastek, spacja rozszerza zaznaczenie, Enter w dół, Tab w prawo' : ''}
          info={sheet ? `Pola: ${sheet.data.regions.length}` : ''}
          zoom={zoom}
          onZoom={setZoom}
          onZoomIn={viewZoomIn}
          onZoomOut={viewZoomOut}
          onActualSize={viewActualSize}
          onFitWidth={viewFitWidth}
          gridVisible={cfg.grid}
          onToggleGrid={() => settings.set({ grid: !cfg.grid })}
          view={viewMode}
          onView={setViewMode}
          disabled={!activeTab}
        />
      )}

      {dragActive && <DropOverlay />}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {functionsOpen && <FunctionsDialog onClose={() => setFunctionsOpen(false)} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} commands={menuCommands} />}
      {searchOpen && <CommandSearch onClose={() => setSearchOpen(false)} items={searchItems} />}
      {missingRecent && <MissingFileDialog name={missingRecent.name} path={missingRecent.path} onAnswer={(a) => void answerMissing(a)} />}
      {marginsOpen && sheet && <MarginsDialog data={sheet.data} onClose={() => setMarginsOpen(false)} onApply={setMargins} />}
      {propsOpen && activeTab && sheet && (
        <SheetPropsDialog
          data={sheet.data}
          file={{
            name: activeTab.file?.name ?? `${activeTab.title}.${FILE_EXT}`,
            location: activeTab.file ? activeTab.file.path ?? activeTab.file.name : null,
            fileSize: activeTab.fileSize ?? null,
            savedAt: activeTab.savedAt ?? null,
            dirty: tabDirty(activeTab),
          }}
          historySteps={sheet.historySteps()}
          onClose={() => setPropsOpen(false)}
          onChangePage={changePage}
        />
      )}
      {unsavedDlg && (
        <UnsavedDialog
          names={unsavedDlg.names}
          action={unsavedDlg.action}
          onAnswer={(a) => {
            const r = unsavedDlg.resolve;
            setUnsavedDlg(null);
            r(a);
          }}
        />
      )}
    </div>
  );
}

/** Krótki komunikat u góry obszaru roboczego. */
const Toast: React.FC<{ message: string; fading: boolean }> = ({ message, fading }) => (
  <div
    data-testid="toast"
    style={{ opacity: fading ? 0 : 1, transition: `opacity ${TOAST_FADE_MS}ms ease-out` }}
    className="absolute top-3 left-1/2 -translate-x-1/2 bg-[color:var(--h-2b2b2b,#2b2b2b)] border border-[color:var(--h-444444,#444444)] text-[color:var(--h-dddddd,#dddddd)] px-3 py-1.5 rounded shadow-lg text-[11px] flex items-center gap-1.5 z-50 pointer-events-none max-w-[520px]"
  >
    <Info size={12} className="text-[color:var(--h-999999,#999999)] shrink-0" />
    <span>{message}</span>
  </div>
);
