/** Złamania wierszy, schowek, karty i pytanie o niezapisane zmiany. */
import { newSheetPage, sheetBox, typeField, typeKeys, regionTexts, deselect } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  const sel = (id) => `[data-testid=${id}]`;

  // Equation Break: przycisk „+↲” łamie wiersz przy dodawaniu
  await typeField(page, 130, '1+2', { commit: false });
  await page.getByTestId('tool-\u0001b+').click();
  await typeKeys(page, '3=');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  t.ok('Equation Break dzieli pole na 2 wiersze', (await page.locator('.mreg .mline').count()) >= 2);
  t.eq('symbol Equation Break jest czarny', await page.locator('.mbrk').first().evaluate((e) => getComputedStyle(e).color), 'rgb(0, 0, 0)');
  const txt = (await regionTexts(page)).join('|');
  t.ok('wynik po złamaniu to 6', /6/.test(txt), txt);

  // schowek: kopiuj i wklej pole
  const n0 = (await regionTexts(page)).length;
  await page.keyboard.press('Control+c');
  const bb = await sheetBox(page);
  await page.mouse.click(bb.x + 130, bb.y + 400);
  await page.keyboard.press('Control+v');
  await page.waitForTimeout(250);
  const n1 = (await regionTexts(page)).length;
  t.ok('Ctrl+C / Ctrl+V dubluje pole', n1 === n0 + 1, `${n0} → ${n1}`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  t.eq('Ctrl+Z cofa wklejenie', (await regionTexts(page)).length, n0);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(200);
  t.eq('Ctrl+Y ponawia wklejenie', (await regionTexts(page)).length, n1);

  // karty
  const tabs0 = await page.locator(sel('tab-title')).count();
  await page.keyboard.press('Control+n');
  await page.waitForTimeout(300);
  t.eq('Ctrl+N dodaje kartę', await page.locator(sel('tab-title')).count(), tabs0 + 1);
  t.eq('nowa karta jest pusta', (await regionTexts(page)).length, 0);
  await page.keyboard.press('Control+w');
  await page.waitForTimeout(300);
  t.eq('Ctrl+W zamyka czystą kartę', await page.locator(sel('tab-title')).count(), tabs0);

  // zamknięcie brudnej karty pyta o zapis (po zamknięciu nowej karty aktywna może być inna – wybieramy zmienioną)
  await page.locator(sel('tab-dirty')).first().locator('xpath=ancestor::*[contains(@class,"group") or self::div][1]').click().catch(() => {});
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+w');
  await page.waitForTimeout(300);
  t.eq('zamknięcie zmienionej karty pyta o zapis', await page.locator(sel('unsaved-text')).count(), 1);
  await page.click(sel('unsaved-cancel'));
  await page.waitForTimeout(200);
  t.eq('Anuluj zostawia kartę', await page.locator(sel('tab-title')).count(), tabs0);
  await page.keyboard.press('Control+w');
  await page.waitForTimeout(300);
  await page.click(sel('unsaved-discard'));
  await page.waitForTimeout(300);
  t.eq('Nie zapisuj zamyka kartę', await page.locator(sel('tab-title')).count(), tabs0 - 1);

  t.eq('bez błędów strony', errors, []);
  await page.close();
}
