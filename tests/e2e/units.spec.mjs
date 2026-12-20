/** Jednostki wyniku: edycja, Backspace w pustej jednostce usuwa wynik. */
import { newSheetPage, regionTexts, typeField } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  await typeField(page, 130, '2*m+100*cm=');
  const r = (await regionTexts(page))[0].replace(/\s/g, '');
  t.ok('wynik z jednostką: 3m', r.endsWith('3m'), r);
  t.ok('nazwa jednostki jest oznaczona (k-unit)', (await page.locator('.k-unit').count()) >= 1);
  await typeField(page, 190, 'm:3');
  await typeField(page, 250, 'm*2=');
  t.ok('zmienna przesłania jednostkę', (await regionTexts(page))[2].replace(/\s/g, '').endsWith('=6'));

  // edycja jednostki wyniku: kliknięcie, skasowanie, kolejny Backspace usuwa wynik i wraca na koniec działania
  await page.keyboard.press('Escape');
  await typeField(page, 400, '5*kN=');
  await page.locator('[data-unit]').last().click();
  await page.waitForTimeout(150);
  await page.keyboard.press('End');
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Backspace');
    const txt = (await regionTexts(page)).at(-1).replace(/\s/g, '');
    if (!txt.includes('=')) break;
  }
  const after = (await regionTexts(page)).at(-1).replace(/\s/g, '');
  t.ok('po skasowaniu jednostki Backspace usuwa wynik', !after.includes('='), after);
  await page.keyboard.type('+1*kN=');
  await page.keyboard.press('Escape');
  t.ok('po powrocie można dalej pisać wzór', (await regionTexts(page)).at(-1).replace(/\s/g, '').includes('6'));
  t.eq('bez błędów strony', errors, []);
  await page.close();
}
