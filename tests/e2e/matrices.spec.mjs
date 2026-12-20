/** Macierze w edytorze: Ctrl+M, nowa kolumna/wiersz, wyznacznik, zestaw zmiennych po lewej stronie :=, zaznaczanie komórek. */
import { deselect, newSheetPage, regionTexts, sheetBox, typeField } from './lib.mjs';

const cell = async (page, text) => {
  await page.keyboard.type(text);
};

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  const bb = await sheetBox(page);

  // macierz 2×2: Ctrl+M, Shift+Spacja (kolumna), Shift+Enter (wiersz)
  await page.mouse.click(bb.x + 130, bb.y + 130);
  await page.keyboard.type('A:');
  await page.keyboard.press('Control+m');
  await cell(page, '1');
  await page.keyboard.press('Shift+Space');
  await cell(page, '2');
  await page.keyboard.press('Shift+Enter'); // nowy wiersz; kursor w tej samej kolumnie (druga)
  await cell(page, '4');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft'); // do pierwszej komórki nowego wiersza
  await cell(page, '3');
  await page.keyboard.press('Escape');
  t.eq('macierz ma 4 komórki', await page.locator('.mmat').first().locator('.mmc').count(), 4);

  await typeField(page, 250, '|A>=');
  t.ok('wyznacznik macierzy = −2', (await regionTexts(page)).some((x) => x.replace(/\s/g, '').endsWith('−2')));

  await typeField(page, 310, 'A=');
  t.ok('wynik macierzowy ma nawiasy i komórki', (await page.locator('.mreg').nth(2).locator('[data-rcell]').count()) === 4);

  // zestaw zmiennych: [b c d] := [1 2 3]
  await deselect(page);
  await page.mouse.click(bb.x + 130, bb.y + 430);
  await page.keyboard.press('Control+m');
  await cell(page, 'b');
  await page.keyboard.press('Shift+Space');
  await cell(page, 'c');
  await page.keyboard.press('Shift+Space');
  await cell(page, 'd');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type(':');
  await page.keyboard.press('Control+m');
  await cell(page, '1');
  await page.keyboard.press('Shift+Space');
  await cell(page, '2');
  await page.keyboard.press('Shift+Space');
  await cell(page, '3');
  await page.keyboard.press('Escape');
  await typeField(page, 560, 'c=');
  await typeField(page, 620, 'd=');
  const txt = (await regionTexts(page)).map((x) => x.replace(/\s/g, ''));
  t.ok('c = 2', txt.some((x) => x === 'c=2'), JSON.stringify(txt));
  t.ok('d = 3', txt.some((x) => x === 'd=3'), JSON.stringify(txt));
  t.eq('nazwy w zestawie nie są niezdefiniowane', await page.locator('.mreg').nth(3).locator('.k-undef').count(), 0);

  // zaznaczanie komórek: Shift+← najpierw zaznacza znak, potem przechodzi na zaznaczanie komórek
  await deselect(page);
  await page.mouse.click(bb.x + 130, bb.y + 700);
  await page.keyboard.press('Control+m');
  await cell(page, '1');
  await page.keyboard.press('Shift+Space');
  await cell(page, '2');
  await page.keyboard.press('Shift+ArrowLeft');
  t.eq('Shift+← zaznacza znak w komórce', await page.locator('.mmc.msel').count(), 0);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.waitForTimeout(100);
  t.eq('kolejne Shift+← zaznacza jedną komórkę', await page.locator('.mmc.msel').count(), 1);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.waitForTimeout(100);
  t.eq('następne rozszerza na sąsiednią', await page.locator('.mmc.msel').count(), 2);
  await page.keyboard.press('Escape');
  t.eq('bez błędów strony', errors, []);
  await page.close();
}
