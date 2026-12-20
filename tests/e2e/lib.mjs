/** Pomocnicy testów w przeglądarce (Playwright). Specyfikacje używają `t` (asercje) i `page`. */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

/** Ładuje Playwright z projektu albo z globalnego katalogu npm. */
export function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try {
    return req('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return createRequire(root + '/x.js')('playwright');
  }
}

export class T {
  constructor(spec) {
    this.spec = spec;
    this.failed = 0;
    this.passed = 0;
  }
  ok(name, cond, extra = '') {
    if (cond) {
      this.passed++;
      console.log('  ok   ', name);
    } else {
      this.failed++;
      console.log('  FAIL ', name, extra);
    }
  }
  eq(name, got, want) {
    this.ok(name, JSON.stringify(got) === JSON.stringify(want), `\n     got : ${JSON.stringify(got)}\n     want: ${JSON.stringify(want)}`);
  }
}

/** Nowa strona z otwartym pustym arkuszem (Ctrl+N). */
export async function newSheetPage(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1250 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForSelector('[data-testid=welcome-screen], [data-testid=sheet-page]');
  await page.keyboard.press('Control+n');
  await page.waitForSelector('[data-testid=sheet-page]');
  await page.waitForTimeout(300);
  return { page, errors };
}

export const sheetBox = (page) => page.locator('[data-testid=sheet-page]').first().boundingBox();

/**
 * Zakłada pole w punkcie (x, y) względem kartki i wpisuje `keys` (`>` = strzałka w prawo), a potem zatwierdza Esc (pole zostaje zaznaczone).
 * Znak `\t` = Tab, `\n` = Enter.
 */
export async function typeField(page, y, keys, { x = 130, commit = true } = {}) {
  const bb = await sheetBox(page);
  await page.mouse.click(bb.x + x, bb.y + y);
  await typeKeys(page, keys);
  if (commit) await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
}

export async function typeKeys(page, keys) {
  for (const k of keys) {
    if (k === '>') await page.keyboard.press('ArrowRight');
    else if (k === '\t') await page.keyboard.press('Tab');
    else if (k === '\n') await page.keyboard.press('Enter');
    else await page.keyboard.type(k);
  }
}

/** Klika przycisk z menu „Operatory” (otwiera panel, jeśli jest zamknięty); `key` to klawisz wstawiany do wzoru (`tool-<klawisz>`). */
export async function clickTool(page, key) {
  if (!(await page.getByTestId('operators-panel').count())) await page.getByTestId('tool-operators').click();
  await page.getByTestId(`tool-${key}`).click();
  await page.waitForTimeout(80);
}

/** Klika w pustą część arkusza (odznacza pola). */
export async function deselect(page) {
  const bb = await sheetBox(page);
  await page.mouse.click(bb.x + bb.width - 60, bb.y + 1000);
  await page.waitForTimeout(120);
}

export const regionTexts = (page) => page.locator('.mreg').allInnerTexts();
export const center = async (loc) => {
  const r = await loc.boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
export async function clickCenter(page, loc) {
  const c = await center(loc);
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(120);
}
/** Ile elementów pulsuje jako aktywny symbol działania. */
export const pulsing = (page) => page.locator('.mopedit, .mopedit-line, .mopedit-bx, .mopedit-m').count();
