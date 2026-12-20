/** Zapis liczb, końcowe zera i ich zakres (dokument / zaznaczone pola), liczby zespolone, silnia. */
import { deselect, newSheetPage, regionTexts, sheetBox, typeField } from './lib.mjs';

const norm = (a) => a.map((x) => x.replace(/\s/g, ''));

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  await typeField(page, 130, '12345.5=');
  await typeField(page, 190, '0.25=');
  await typeField(page, 250, '1.5=');
  await deselect(page);
  t.ok('pasek pokazuje ustawienia domyślne', (await page.locator('[data-testid=opt-scope]').innerText()).includes('domyślne'));

  const setNotation = async (v) => {
    await page.selectOption('[data-testid=opt-notation]', v);
    await page.waitForTimeout(200);
  };
  await setNotation('scientific');
  let r = norm(await regionTexts(page));
  t.ok('naukowy: 1.235·10⁴', r[0].includes('1.235') && r[0].includes('10'), r[0]);
  await setNotation('engineering');
  r = norm(await regionTexts(page));
  t.ok('inżynierski: 12.346·10³', r[0].includes('12.346'), r[0]);
  await setNotation('percent');
  r = norm(await regionTexts(page));
  t.ok('procentowy: 25%', r[1].includes('25%'), r[1]);
  await setNotation('general');
  r = norm(await regionTexts(page));
  t.ok('ogólny: 1.5 dziesiętnie', r[2].endsWith('=1.5'), r[2]);
  await setNotation('decimal');
  await page.click('[data-testid=opt-zeros]');
  await page.waitForTimeout(200);
  r = norm(await regionTexts(page));
  t.ok('końcowe zera: 1.500', r[2].endsWith('=1.500'), r[2]);
  await page.click('[data-testid=opt-zeros]');

  // zakres: ramka na dwóch polach zmienia tylko je
  const bb = await sheetBox(page);
  await page.mouse.move(bb.x + 60, bb.y + 100);
  await page.mouse.down();
  await page.mouse.move(bb.x + 500, bb.y + 215, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  t.ok('pasek: „dla zaznaczonych pól (2)”', (await page.locator('[data-testid=opt-scope]').innerText()).includes('(2)'));
  await setNotation('scientific');
  r = norm(await regionTexts(page));
  t.ok('zmienione zaznaczone pole', r[0].includes('10') && r[0].includes('1.235'), r[0]);
  t.ok('niezaznaczone pole bez zmian', r[2].endsWith('=1.5'), r[2]);
  await page.click('[data-testid=opt-reset]');
  await page.waitForTimeout(200);
  r = norm(await regionTexts(page));
  t.ok('↺ przywraca ustawienia dokumentu', r[0].includes('12345.5'), r[0]);

  // liczby zespolone i silnia
  await deselect(page);
  await typeField(page, 400, '3+4i=');
  await typeField(page, 460, '5!=');
  await typeField(page, 520, 'sqrt(-4>=');
  await typeField(page, 580, '2*i=');
  r = norm(await regionTexts(page));
  t.ok('3+4i = 3+4i', r.some((x) => x.startsWith('3+4i=3+4i')), JSON.stringify(r));
  t.ok('5! = 120', r.some((x) => x === '5!=120'), JSON.stringify(r));
  t.ok('sqrt(−4) = 2i', r.some((x) => x.endsWith('=2i')), JSON.stringify(r));
  t.ok('jednostka urojona w prostym kroju (k-im)', (await page.locator('.k-im').count()) >= 1);
  t.ok('2*i: i to niezdefiniowana zmienna', (await page.locator('.mreg').last().locator('.k-undef').count()) >= 1);
  t.eq('bez błędów strony', errors, []);
  await page.close();
}
