/** Regresje: stopień pierwiastka, kursor po cofnięciu, wektory, pojedyncza komórka, podgląd przeciągania. */
import { newSheetPage, sheetBox, typeField, typeKeys, regionTexts, deselect, center } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);

  // 1. klik w stopień pierwiastka ustawia kursor w stopniu, a nie aktywuje pierwiastka
  await typeField(page, 130, '3', { commit: false });
  await typeKeys(page, '\\');
  await typeKeys(page, '8');
  await page.keyboard.press('Escape');
  await deselect(page);
  const deg = page.locator('.msq-i .mch, .msq-i [data-ni]').first();
  const hasDeg = (await deg.count()) > 0;
  t.ok('pierwiastek ma stopień', hasDeg);
  if (hasDeg) {
    const c = await center(deg);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(150);
    t.eq('klik w stopień nie aktywuje pierwiastka', await page.locator('.mopedit').count(), 0);
    await page.keyboard.type('1');
    const tx = (await regionTexts(page)).join('|');
    t.ok('cyfra trafia do stopnia', /13|31/.test(tx), tx);
  }
  await page.keyboard.press('Escape');
  await deselect(page);

  // 2. cofanie w trakcie edycji nie przerzuca kursora na koniec
  await typeField(page, 330, '12345', { commit: false });
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('9');
  await page.waitForTimeout(1700);
  await page.keyboard.type('8');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  await page.keyboard.type('7');
  const t2 = (await regionTexts(page)).join('|');
  t.ok('po cofnięciu kursor został w środku (129 7 345)', /1297345/.test(t2.replace(/\s/g, '')), t2);
  await page.keyboard.press('Escape');
  await deselect(page);

  // 5. podgląd przeciągania na drugą stronę zgadza się z miejscem po upuszczeniu
  await page.keyboard.press('Control+n');
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1400, height: 3000 });
  await page.click('[data-testid=status-view-page]');
  await page.waitForTimeout(200);
  let bb = await sheetBox(page);
  await page.mouse.click(bb.x + 130, bb.y + 65);
  for (let i = 0; i < 120; i++) await page.keyboard.press('Enter');
  await typeKeys(page, '1+1=');
  await page.keyboard.press('Escape');
  await deselect(page);
  await typeField(page, 520, '7+8=');
  await deselect(page);
  bb = await sheetBox(page);
  t.ok('są dwie strony', bb.height > 2000, String(bb.height));
  const reg = page.locator('.mreg[data-rid]').filter({ hasText: '7' }).first();
  const b0 = await reg.boundingBox();
  const ty = bb.y + 1123 + 225 + 300;
  await page.mouse.move(b0.x + 6, b0.y + b0.height / 2);
  await page.mouse.down();
  await page.mouse.move(b0.x + 6, b0.y + 100, { steps: 5 });
  await page.mouse.move(b0.x + 6, ty, { steps: 20 });
  await page.waitForTimeout(250);
  const during = (await reg.boundingBox()).y;
  t.eq('w trakcie przeciągania nie ma przesuniętej kopii', await page.locator('.mcont').count(), 0);
  t.ok('pole nie jest ucięte w trakcie przeciągania', !(await reg.evaluate((e) => e.style.clipPath)));
  await page.mouse.up();
  await page.waitForTimeout(250);
  const after = (await reg.boundingBox()).y;
  t.ok('podgląd przeciągania = miejsce po upuszczeniu', Math.abs(during - after) < 3, `${during} vs ${after}`);

  t.eq('bez błędów strony', errors, []);
  await page.close();
}
