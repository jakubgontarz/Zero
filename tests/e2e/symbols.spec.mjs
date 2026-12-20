/** Symbole działania: strzałki i kliknięcie myszą aktywują je (biało-niebieskie pulsowanie), klawisz zamienia. */
import { clickCenter, deselect, newSheetPage, pulsing, regionTexts, typeField } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  await typeField(page, 130, 'a+b');
  await typeField(page, 190, '(a+b>*c');
  await typeField(page, 250, '1/2');
  await typeField(page, 310, '\\4');
  await typeField(page, 370, 'x^2');
  await typeField(page, 430, '|a>+1');
  await typeField(page, 490, 'b:3');
  await typeField(page, 550, '5!');

  const probe = async (name, selector, nth = 0, dx = 0.5, dy = 0.5, expect = 1) => {
    await deselect(page);
    const el = page.locator(selector).nth(nth);
    const r = await el.boundingBox();
    if (!r) return t.ok(name + ' (brak elementu)', false);
    await page.mouse.click(r.x + r.width * dx, r.y + r.height * dy);
    await page.waitForTimeout(120);
    const n = await pulsing(page);
    t.ok(`klik: ${name}`, n >= expect, `pulsuje ${n}`);
  };
  await probe('plus', '.mop', 0);
  await probe('nawias (lewy)', '.mparen:not(.mdetn) .mpl', 0, 0.5, 0.5, 2);
  await probe('nawias (prawy)', '.mparen:not(.mdetn) .mpr', 0, 0.5, 0.5, 2);
  await probe('kreska ułamka', '.mfbar');
  await probe('znak pierwiastka', '.msq-r', 0, 0.5, 0.7, 2);
  await probe('kreska pierwiastka', '.msq-b', 0, 0.5, 0.02, 2);
  await probe('daszek potęgi', '.mhat');
  await probe('kreska wyznacznika', '.mdetn .mpl', 0, 0.5, 0.5, 2);
  await probe('definicja :=', '.massign');
  await probe('silnia !', '.mfact');

  await deselect(page);
  const digit = page.locator('.mparen .mpb .mc').first();
  const r = await digit.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  t.eq('klik w liczbę w nawiasie nie aktywuje symbolu', await pulsing(page), 0);

  // zamiana klawiszem: + → ułamek, kreski → nawias
  await deselect(page);
  await clickCenter(page, page.locator('.mop').first());
  await page.keyboard.type('/');
  await page.keyboard.press('Escape');
  t.ok('„/” na plusie robi ułamek', (await page.locator('.mfrac').count()) === 2);
  await deselect(page);
  await clickCenter(page, page.locator('.mdetn .mpl').first());
  await page.keyboard.type('(');
  await page.keyboard.press('Escape');
  t.eq('„(” na kreskach daje nawias', await page.locator('.mdetn').count(), 0);

  // strzałki dochodzą do symbolu
  await deselect(page);
  await typeField(page, 640, 'p+q', { commit: false });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  t.ok('strzałka ← staje na symbolu', (await pulsing(page)) === 1);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  t.ok('Backspace na symbolu usuwa go', !(await regionTexts(page)).some((x) => x.includes('p+q')));
  t.eq('bez błędów strony', errors, []);
  await page.close();
}
