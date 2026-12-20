/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pliki upuszczane na okno programu (przeciąganie z Eksploratora): zebranie z `DataTransfer`.
 * Sama logika bez interfejsu; otwieranie robi `App`.
 */

/** Plik upuszczony na okno. `handle` (tylko Chromium) pozwala potem zapisać arkusz w tym samym pliku. */
export interface DropItem {
  file: File;
  handle?: Promise<any>;
}

/** Czy przeciągany jest plik z dysku (a nie np. tekst zaznaczony na stronie). */
export function dragHasFiles(dt: DataTransfer | null | undefined): boolean {
  return !!dt && Array.from(dt.types ?? []).includes('Files');
}

/**
 * Zbiera upuszczone pliki. MUSI być wywołane synchronicznie w obsłudze `drop` (po niej `DataTransfer` jest już pusty).
 * W Chromium dla każdego pliku prosi też o uchwyt systemu plików (zapis „w miejscu” bez okna „Zapisz jako”).
 */
export function collectDropItems(dt: DataTransfer): DropItem[] {
  const out: DropItem[] = [];
  const items = Array.from(dt.items ?? []).filter((i) => i.kind === 'file');
  if (items.length) {
    for (const it of items) {
      const file = it.getAsFile();
      if (!file) continue;
      let handle: Promise<any> | undefined;
      try {
        const get = (it as any).getAsFileSystemHandle;
        if (typeof get === 'function') handle = Promise.resolve(get.call(it)).catch(() => null);
      } catch {
        /* brak uchwytu: otwieramy z samych bajtów */
      }
      out.push({ file, handle });
    }
    return out;
  }
  return Array.from(dt.files ?? []).map((file) => ({ file }));
}

/** Nazwa pliku bez rozszerzenia. */
export const baseNameOf = (name: string): string => name.replace(/\.[^/.]+$/, '');
