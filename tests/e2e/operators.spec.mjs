/** Menu „Operatory” oraz porównania i działania logiczne (< > ≤ ≥ = ≠ ∧ ∨ ¬): wpisywanie, skróty, menu, obliczenia, symbole. */
import { clickCenter, clickTool, deselect, newSheetPage, pulsing, regionTexts, sheetBox, typeField } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  const flat = async () => (await regionTexts(page)).map((s) => s.replace(/\s+/g, ''));
  const last = async () => (await flat()).at(-1) ?? '';
  const startField = async (y) => {
    const bb = await sheetBox(page);
    await page.mouse.click(bb.x + 130, bb.y + y);
  };

  // ---- menu „Operatory” ----
  t.eq('na pasku nie ma osobnych przycisków działań', await page.getByTestId('tool-+').count(), 0);
  t.eq('jest jeden przycisk „Operatory”', await page.getByTestId('tool-operators').count(), 1);
  await page.getByTestId('tool-operators').click();
  t.eq('panel się otwiera', await page.getByTestId('operators-panel').count(), 1);
  const groups = await page.locator('[data-testid^=operators-group-]').count();
  t.eq('panel ma 7 kategorii', groups, 7);
  t.ok('kategoria Porównania', (await page.getByTestId('operators-group-Porównania').count()) === 1);
  t.ok('przycisk bez działania jest wyszarzony', (await page.getByTestId('tool-int').getAttribute('aria-disabled')) === 'true');
  await page.keyboard.press('Escape');
  t.eq('Escape zamyka panel', await page.getByTestId('operators-panel').count(), 0);
  await page.getByTestId('tool-operators').click();
  await page.mouse.click(5, 300);
  t.eq('kliknięcie poza panelem zamyka go', await page.getByTestId('operators-panel').count(), 0);

  // ---- wpisywanie z klawiatury ----
  await typeField(page, 130, '1<2=');
  t.ok('1<2= → 1', /^1<2=1/.test(await last()), await last());
  await typeField(page, 190, '3<=2=');
  t.ok('3<=2= → ≤ i wynik 0', /^3≤2=0/.test(await last()), await last());
  await startField(250);
  await page.keyboard.type('5');
  await page.keyboard.type('>');
  await page.keyboard.type('=');
  await page.keyboard.type('5=');
  await page.keyboard.press('Escape');
  t.ok('5>=5= → ≥ i wynik 1', /^5≥5=1/.test(await last()), await last());
  await typeField(page, 310, '1<2<3=');
  t.ok('łańcuch 1<2<3 → 1', /^1<2<3=1/.test(await last()), await last());

  // ---- skróty: Ctrl+=, Ctrl+3, Ctrl+Shift+7/2/1 ----
  await startField(370);
  await page.keyboard.type('2');
  await page.keyboard.press('Control+Equal');
  await page.keyboard.type('2=');
  await page.keyboard.press('Escape');
  t.ok('Ctrl+= → logiczne „równe”, wynik 1', /^2=2=1/.test(await last()), await last());
  t.eq('logiczne równe jest rysowane grubo', await page.locator('.meq').count(), 1);
  await startField(430);
  await page.keyboard.type('2');
  await page.keyboard.press('Control+Digit3');
  await page.keyboard.type('3=');
  await page.keyboard.press('Escape');
  t.ok('Ctrl+3 → ≠, wynik 1', /^2≠3=1/.test(await last()), await last());
  await startField(490);
  await page.keyboard.type('1<2');
  await page.keyboard.press('Control+Shift+Digit7');
  await page.keyboard.type('2<3=');
  await page.keyboard.press('Escape');
  t.ok('Ctrl+Shift+7 → ∧, wynik 1', /^1<2∧2<3=1/.test(await last()), await last());
  await startField(550);
  await page.keyboard.type('1<0');
  await page.keyboard.press('Control+Shift+Digit2');
  await page.keyboard.type('0<1=');
  await page.keyboard.press('Escape');
  t.ok('Ctrl+Shift+2 → ∨, wynik 1', /^1<0∨0<1=1/.test(await last()), await last());
  await startField(610);
  await page.keyboard.type('1');
  await page.keyboard.press('Control+Shift+Digit7');
  await page.keyboard.press('Control+Shift+Digit1');
  await page.keyboard.type('0=');
  await page.keyboard.press('Escape');
  t.ok('Ctrl+Shift+1 → ¬, wynik 1∧¬0 = 1', /^1∧¬0=1/.test(await last()), await last());

  // ---- menu: wstawianie przyciskiem ----
  await startField(670);
  await page.keyboard.type('4');
  await clickTool(page, '≥');
  t.eq('panel zamyka się po wyborze', await page.getByTestId('operators-panel').count(), 0);
  await page.keyboard.type('4=');
  await page.keyboard.press('Escape');
  t.ok('przycisk ≥ w menu, wynik 1', /^4≥4=1/.test(await last()), await last());
  await startField(730);
  await page.keyboard.type('(1');
  await clickTool(page, '∨');
  await page.keyboard.type('0');
  await page.keyboard.press('ArrowRight');
  await clickTool(page, '∧');
  await page.keyboard.type('0=');
  await page.keyboard.press('Escape');
  t.ok('menu: (1∨0)∧0 = 0 (nawias rysowany grafiką)', /^1∨0∧0=0/.test(await last()), await last());
  // przycisk bez działania nic nie wstawia
  await startField(790);
  await page.keyboard.type('7');
  await page.getByTestId('tool-operators').click();
  await page.getByTestId('tool-int').click({ force: true });
  t.eq('przycisk bez działania nie zamyka panelu', await page.getByTestId('operators-panel').count(), 1);
  await page.keyboard.press('Escape');
  await page.keyboard.type('=');
  await page.keyboard.press('Escape');
  t.ok('przycisk bez działania nie zmienia wzoru', /^7=7/.test(await last()), await last());

  // przyciski z dotychczasowego paska nadal działają z menu
  await startField(850);
  await page.keyboard.type('1');
  await clickTool(page, '+');
  await page.keyboard.type('2=');
  await page.keyboard.press('Escape');
  t.ok('plus z menu', /^1\+2=3/.test(await last()), await last());

  // ---- symbol porównania: kolor, klik, zamiana klawiszem ----
  await deselect(page);
  t.eq('znak porównania jest czarny', await page.locator('.mcmp').first().evaluate((e) => getComputedStyle(e).color), 'rgb(0, 0, 0)');
  await typeField(page, 910, '2<3', { commit: false });
  await page.keyboard.press('Escape');
  await deselect(page);
  await clickCenter(page, page.locator('.mreg').last().locator('.mcmp'));
  t.eq('klik w znak < aktywuje go (pulsuje)', await pulsing(page), 1);
  await page.keyboard.type('=');
  t.ok('zaznaczone < i = → ≤', /≤/.test((await regionTexts(page)).at(-1)), (await regionTexts(page)).at(-1));
  await page.keyboard.type('>');
  t.ok('zaznaczony znak i > → >', />/.test((await regionTexts(page)).at(-1)) && !/≤/.test((await regionTexts(page)).at(-1)));
  await page.keyboard.press('Escape');

  // ---- błędy: niezgodne jednostki zaznaczają znak na czerwono ----
  await deselect(page);
  await typeField(page, 970, '2*m<3*s=');
  t.ok('2 m < 3 s → błąd', (await page.locator('.mreg').last().locator('.merr').count()) + (await page.locator('.mreg .merr-obj').count()) > 0);
  t.ok('błąd dotyczy znaku porównania', (await page.locator('.mreg').last().locator('.mcmp.merr-obj').count()) === 1);

  t.eq('brak błędów JS', errors, []);
  await page.close();
}
