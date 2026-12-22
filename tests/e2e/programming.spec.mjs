/** Menu „Programming”: program z liniami (Enter), poziomy (szare kreski po prawej, tylko w edycji), skróty, operatory edytora. */
import { newSheetPage, sheetBox, typeField } from './lib.mjs';

export default async function ({ browser, url, t }) {
  const { page, errors } = await newSheetPage(browser, url);
  const flat = async () => (await page.locator('.mreg').allInnerTexts()).map((s) => s.replace(/\s+/g, ''));
  const last = async () => (await flat()).at(-1) ?? '';
  const startField = async (y) => {
    const bb = await sheetBox(page);
    await page.mouse.click(bb.x + 130, bb.y + y);
  };
  const key = (k) => page.keyboard.press(k);

  // ---- menu ----
  t.eq('jest przycisk Programming', await page.getByTestId('tool-programming').count(), 1);
  await page.getByTestId('tool-programming').click();
  t.eq('panel się otwiera', await page.getByTestId('programming-panel').count(), 1);
  const ids = ['prog', 'prog-assign', 'prog-if', 'prog-else', 'prog-elseif', 'prog-alsoif', 'prog-while', 'prog-for', 'prog-break', 'prog-continue', 'prog-return', 'prog-try'];
  for (const id of ids) t.eq(`w menu jest ${id}`, await page.getByTestId(`tool-${id}`).count(), 1);
  await key('Escape');
  t.eq('Escape zamyka panel', await page.getByTestId('programming-panel').count(), 0);

  // ---- program z zrzutu: a(x) := if x>0 / t←-1 / else / t←1 / return x·t ----
  await startField(130);
  await page.keyboard.type('f(x):');
  await key('BracketRight'); // ] = program
  t.eq('] tworzy program z jedną linią', await page.locator('.mprl').count(), 1);
  await page.keyboard.type('}x>0'); // } = if (zagnieżdżona linia powstaje sama)
  t.eq('if zamienia pustą linię pod sobą w blok', await page.locator('.mprl').count(), 2);
  t.ok('słowo kluczowe if jest narysowane', (await page.locator('.mkw').first().innerText()) === 'if');
  t.ok('szare kreski po prawej są widoczne', (await page.locator('.mprgb').count()) > 0);
  await key('ArrowDown');
  await page.keyboard.type('t{-1');
  await key('ArrowRight'); // szczelina za szarą kreską (poziom 0)
  t.ok('kursor w szczelinie jest narysowany na całej wysokości instrukcji', (await page.locator('.mprs-on').count()) === 2, String(await page.locator('.mprs-on').count()));
  await key('Control+Shift+BracketRight'); // else na poziomie 0
  t.eq('else dodaje linię i dolną linię', await page.locator('.mprl').count(), 4);
  t.ok('po wpisaniu else słowo jest zaznaczone (nie ma kursora z jego prawej strony)', (await page.locator('.mkw.mopedit').count()) === 1);
  await key('ArrowRight'); // kursor przed dwuliniq bloku else
  t.eq('przed kreską bloku stoi kursor na jego wysokości', await page.locator('.mprcx').count(), 1);
  await key('ArrowRight'); // dwulinia zaznaczona (mruga)
  t.eq('kreska bloku zaznaczona', await page.locator('.mprb-sel').count(), 1);
  await key('ArrowRight'); // wnętrze bloku
  await page.keyboard.type('t{1');
  await key('Enter');
  t.eq('Enter dodaje linię', await page.locator('.mprl').count(), 5);
  await page.locator('.mprl:last-child .mprs[data-gut="1"]').click(); // poziom 0: klik w szczelinę za szarą kreską
  await key('Control+Backslash'); // return
  await page.keyboard.type('x*t');
  t.ok('return jest narysowany', (await page.locator('.mkw').allInnerTexts()).includes('return'));
  await key('Escape');
  t.ok('szare kreski są widoczne także po wyjściu z pola', (await page.locator('.mprgb').count()) > 0);
  t.eq('niebieska kreska tylko w edycji', await page.locator('.mprgb-cur').count(), 0);
  t.ok('lewe kreski poziomów są widoczne po edycji', (await page.locator('.mprb').count()) >= 2);

  await typeField(page, 330, 'f(3)=');
  t.ok('f(3)= → −3', /f3=[−-]3/.test(await last()), await last());

  // ---- Backspace w pustym programie usuwa go; operatory z menu ----
  await startField(430);
  await page.getByTestId('tool-programming').click();
  await page.getByTestId('tool-prog').click();
  t.eq('przycisk ‖ wstawia program', await page.locator('.mprog').count() >= 1, true);
  await page.getByTestId('tool-programming').click();
  await page.getByTestId('tool-prog-while').click();
  t.ok('przycisk while', (await page.locator('.mkw').allInnerTexts()).includes('while'));
  await key('Escape');

  t.eq('brak błędów w konsoli', errors.length, 0);
  await page.close();
}
