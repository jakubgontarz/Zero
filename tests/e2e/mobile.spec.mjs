/** Ekran dotykowy: klawiatura ekranowa (ukryte pole) i przycisk „Pole matematyczne”. */
export default async function ({ browser, url, t }) {
  const bctx = await browser.newContext({ viewport: { width: 900, height: 700 }, hasTouch: true, isMobile: true });
  const page = await bctx.newPage();
  await page.goto(url);
  await page.waitForSelector('[data-testid="tool-math"]');
  const bb = await page.locator('[data-testid="sheet-scroll"]').boundingBox();
  await page.touchscreen.tap(bb.x + 200, bb.y + 150);
  await page.click('[data-testid="tool-math"]');
  t.eq('Pole matematyczne: puste pole z jednym placeholderem', await page.locator('.mreg.editing .mph').count(), 1);
  t.eq('klawiatura ekranowa: fokus na ukrytym polu', await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'kbd-proxy');
  await page.locator('[data-testid="kbd-proxy"]').evaluate((el) => {
    el.value = '\u200b2+3';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: '2+3', inputType: 'insertText' }));
  });
  await page.waitForTimeout(100);
  t.ok('znaki z klawiatury ekranowej trafiają do pola', /2\s*\+\s*3/.test(await page.locator('.mreg.editing').innerText()));
  await bctx.close();
}
