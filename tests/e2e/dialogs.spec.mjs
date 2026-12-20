/** Menu, okna dialogowe i wyszukiwarka poleceń. */
import { newSheetPage } from './lib.mjs';

const menu = async (page, id, item) => {
  await page.click(`[data-testid=menu-${id}]`);
  await page.click(`[data-testid=${item}]`);
  await page.waitForTimeout(150);
};

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);

  // funkcje wbudowane
  await menu(page, 'help', 'menu-functions');
  t.ok('okno funkcji się otwiera', (await page.locator('[data-testid=functions-list]').count()) === 1);
  const rows = await page.locator('[data-testid=functions-list]').innerText();
  t.ok('lista zawiera sin, eigenvecs, polyroots, Re', ['sin', 'eigenvecs', 'polyroots', 'Re'].every((n) => rows.includes(n)));
  t.ok('lista nie zawiera usuniętego fact', !/\bfact\b/.test(rows));
  await page.fill('[data-testid=functions-search]', 'macierz');
  await page.waitForTimeout(150);
  const filtered = await page.locator('[data-testid=functions-list]').innerText();
  t.ok('wyszukiwanie zawęża listę', filtered.length < rows.length && filtered.length > 0);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  t.eq('Esc zamyka okno funkcji', await page.locator('[data-testid=functions-list]').count(), 0);

  // o programie
  await menu(page, 'help', 'menu-about');
  t.eq('okno „O programie”', await page.locator('[data-testid=about-close]').count(), 1);
  await page.click('[data-testid=about-close]');
  await page.waitForTimeout(150);
  t.eq('zamknięcie „O programie”', await page.locator('[data-testid=about-close]').count(), 0);

  // ustawienia
  await menu(page, 'edit', 'menu-settings');
  t.eq('okno ustawień', await page.locator('[data-testid=settings-close]').count(), 1);
  await page.click('[data-testid=set-theme-light]').catch(() => {});
  await page.click('[data-testid=settings-close]');
  await page.waitForTimeout(150);
  t.eq('zamknięcie ustawień', await page.locator('[data-testid=settings-close]').count(), 0);

  // wyszukiwarka poleceń
  await page.keyboard.press('Control+f');
  await page.waitForTimeout(150);
  t.eq('Ctrl+F otwiera wyszukiwarkę poleceń', await page.locator('[data-testid=command-search]').count(), 1);
  await page.fill('[data-testid=command-search-input]', 'margines');
  await page.waitForTimeout(150);
  t.ok('wyszukiwarka znajduje marginesy', (await page.locator('[data-testid=command-search-item]').count()) >= 1);
  await page.keyboard.press('Escape');

  // właściwości arkusza
  await menu(page, 'file', 'menu-properties');
  t.eq('właściwości arkusza', await page.locator('[data-testid=sp-close]').count(), 1);
  await page.click('[data-testid=sp-close]');

  // pasek statusu / opcji można ukryć (pozycje menu Widok nie zamykają menu)
  await page.click('[data-testid=menu-view]');
  const item = (id) => page.click(`[data-testid=${id}]`).then(() => page.waitForTimeout(150));
  await item('menu-status-bar');
  t.eq('pasek statusu ukryty', await page.locator('[data-testid=status-bar]').count(), 0);
  await item('menu-status-bar');
  t.eq('pasek statusu widoczny', await page.locator('[data-testid=status-bar]').count(), 1);
  await item('menu-options-bar');
  t.eq('pasek opcji ukryty', await page.locator('[data-testid=options-bar]').count(), 0);
  await item('menu-options-bar');
  t.eq('pasek opcji widoczny', await page.locator('[data-testid=options-bar]').count(), 1);
  await page.keyboard.press('Escape');
  t.eq('bez błędów strony', errors, []);
  await page.close();
}
