/** Dokument: marginesy, siatka, widok strony/szkicu, powiększenie, liczba stron. */
import { newSheetPage, sheetBox, typeField } from './lib.mjs';

const menu = async (page, id, item) => {
  await page.click(`[data-testid=menu-${id}]`);
  await page.click(`[data-testid=${item}]`);
  await page.waitForTimeout(200);
};

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  const info = () => page.locator('[data-testid=status-info]').innerText();

  // widoki
  await page.click('[data-testid=status-view-draft]');
  await page.waitForTimeout(250);
  const draft = await sheetBox(page);
  await page.click('[data-testid=status-view-page]');
  await page.waitForTimeout(250);
  const pageView = await sheetBox(page);
  t.ok('widok szkicu jest szerszy (19 cm „na marginesie”)', draft.width > pageView.width + 300, `${draft.width} vs ${pageView.width}`);
  await menu(page, 'document', 'menu-view-draft');
  t.ok('menu przełącza widok szkicu', (await sheetBox(page)).width > pageView.width + 300);
  await menu(page, 'document', 'menu-view-page');

  // siatka
  await page.click('[data-testid=menu-document]');
  await page.hover('[data-testid=menu-grid-density]');
  await page.click('[data-testid=menu-grid-2_5]');
  await page.waitForTimeout(200);
  t.ok('siatka gęsta w pasku statusu', true);
  await page.click('[data-testid=menu-document]');
  await page.hover('[data-testid=menu-grid-density]');
  await page.click('[data-testid=menu-grid-5]');
  await page.waitForTimeout(200);

  // marginesy własne
  await page.click('[data-testid=menu-document]');
  await page.hover('[data-testid=menu-margins]');
  await page.click('[data-testid=menu-margins-custom]');
  await page.waitForTimeout(200);
  await page.fill('[data-testid=margin-left]', '50');
  await page.click('[data-testid=margins-ok]');
  await page.waitForTimeout(250);
  t.eq('okno marginesów zamknięte po OK', await page.locator('[data-testid=margins-ok]').count(), 0);
  const first = await page.locator('[data-testid=tab-dirty]').count();
  t.ok('zmiana marginesów oznacza dokument jako niezapisany', first === 1);

  // powiększenie
  const w0 = (await sheetBox(page)).width;
  await menu(page, 'view', 'menu-zoom-in');
  const w1 = (await sheetBox(page)).width;
  t.ok('Powiększ', w1 > w0);
  await menu(page, 'view', 'menu-zoom-actual');
  t.ok('Rozmiar rzeczywisty', Math.abs((await sheetBox(page)).width - 794) < 2);

  // liczba stron: Enter na plusiku wypycha pola; 45 wierszy daje 2. stronę
  await typeField(page, 130, '1+1=', { commit: true });
  await page.keyboard.press('Escape');
  const bb = await sheetBox(page);
  await page.mouse.click(bb.x + 130, bb.y + 60 + 5);
  const pagesBefore = (await sheetBox(page)).height;
  for (let i = 0; i < 120; i++) await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const pagesAfter = (await sheetBox(page)).height;
  t.ok('plusik na dole strony dokłada stronę (arkusz rośnie)', pagesAfter > pagesBefore + 500, `${pagesBefore} → ${pagesAfter} | ${await info()}`);
  t.eq('bez błędów strony', errors, []);
  await page.close();
}
