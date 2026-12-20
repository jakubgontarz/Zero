/** Podstawy edycji: pola, wyniki, błędy, plusik, Tab/Enter, cofanie, zaznaczanie, usuwanie. */
import { deselect, newSheetPage, regionTexts, sheetBox, typeField } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  await typeField(page, 130, '2+3=');
  t.ok('wynik 2+3=5', (await regionTexts(page))[0].replace(/\s/g, '').includes('5'));
  await typeField(page, 190, 'a:7');
  await typeField(page, 250, 'a*2=');
  t.ok('zmienna a·2=14', (await regionTexts(page))[2].replace(/\s/g, '').endsWith('14'));
  await typeField(page, 310, 'zzz=');
  t.ok('niezdefiniowana nazwa jest oznaczona', (await page.locator('.k-undef').count()) >= 1);
  t.ok('błąd ma czerwony obiekt', (await page.locator('.merr-obj').count()) >= 1);
  await typeField(page, 370, '1/2=');
  t.eq('ułamek', await page.locator('.mfrac').count(), 1);
  await typeField(page, 430, '\\9=');
  t.ok('pierwiastek 3', (await regionTexts(page))[5].replace(/\s/g, '').endsWith('3'));
  await typeField(page, 490, 'x^2');
  t.eq('potęga', await page.locator('.msup-w').count(), 1);
  t.eq('bez błędów strony', errors, []);

  // Tab i Enter: plusik schodzi w dół / idzie w prawo
  await deselect(page);
  const bb = await sheetBox(page);
  await page.mouse.click(bb.x + 130, bb.y + 600);
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  const down = await page.locator('[data-testid=plus]').boundingBox();
  t.ok('Enter: plusik pod polem', !!down && down.y > bb.y + 600);
  await page.keyboard.press('Escape');
  await page.mouse.click(bb.x + 130, bb.y + 700);
  await page.keyboard.type('6');
  await page.keyboard.press('Tab');
  const right = await page.locator('[data-testid=plus]').boundingBox();
  t.ok('Tab: plusik z prawej strony pola', !!right && right.x > bb.x + 130);

  // Backspace w pustym polu usuwa je
  const before = (await page.locator('.mreg').count());
  await page.mouse.click(bb.x + 400, bb.y + 780);
  await page.keyboard.type('9');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  t.eq('Backspace w pustym polu usuwa pole', await page.locator('.mreg').count(), before);

  // cofanie i ponawianie
  const n0 = await page.locator('.mreg').count();
  await deselect(page);
  await typeField(page, 820, '8+8=');
  t.eq('nowe pole', await page.locator('.mreg').count(), n0 + 1);
  // każda zmiana wzoru to osobny krok cofania – cofamy do zniknięcia pola
  for (let i = 0; i < 30 && (await page.locator('.mreg').count()) > n0; i++) await page.keyboard.press('Control+z');
  t.eq('Ctrl+Z cofa do stanu sprzed pola', await page.locator('.mreg').count(), n0);
  for (let i = 0; i < 30 && (await page.locator('.mreg').count()) <= n0; i++) await page.keyboard.press('Control+y');
  t.eq('Ctrl+Y przywraca pole', await page.locator('.mreg').count(), n0 + 1);

  // zaznaczanie ramką i Delete
  await deselect(page);
  const cnt = await page.locator('.mreg').count();
  await page.mouse.move(bb.x + 60, bb.y + 100);
  await page.mouse.down();
  await page.mouse.move(bb.x + 500, bb.y + 215, { steps: 8 });
  await page.mouse.up();
  const sel = await page.locator('.mreg.sel').count();
  t.ok('ramka zaznacza pola', sel >= 1);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  t.eq('Delete usuwa zaznaczone pola', await page.locator('.mreg').count(), cnt - sel);
  t.eq('bez błędów strony (koniec)', errors, []);
  await page.close();
}
