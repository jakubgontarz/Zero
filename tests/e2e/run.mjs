/**
 * Uruchamia testy w przeglądarce: `npm run test:e2e`.
 * Wymaga Playwright z Chromium (`npm i -D playwright && npx playwright install chromium`) albo globalnej instalacji.
 * Serwer deweloperski (Vite, port 3111) jest uruchamiany automatycznie, jeśli jeszcze nie działa.
 * Argumenty: nazwy specyfikacji do uruchomienia (np. `symbols numbers`).
 */
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { loadPlaywright, T } from './lib.mjs';

const PORT = 3111;
const BASE = `http://localhost:${PORT}/Zero/`;
const { chromium } = loadPlaywright();

async function alive() {
  try {
    return (await fetch(BASE)).ok;
  } catch {
    return false;
  }
}

let server = null;
if (!(await alive())) {
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: false });
  for (let i = 0; i < 60 && !(await alive()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await alive())) {
    console.error('Nie udało się uruchomić serwera Vite');
    server.kill();
    process.exit(2);
  }
}

const only = process.argv.slice(2);
const specs = readdirSync(new URL('.', import.meta.url))
  .filter((f) => f.endsWith('.spec.mjs'))
  .filter((f) => !only.length || only.some((o) => f.startsWith(o)))
  .sort();

const browser = await chromium.launch();
let failed = 0;
let passed = 0;
for (const f of specs) {
  console.log(`\n== ${f}`);
  const t = new T(f);
  try {
    const mod = await import(new URL(f, import.meta.url));
    await mod.default({ browser, url: BASE, t });
  } catch (e) {
    t.ok('wyjątek w teście', false, String(e).split('\n')[0]);
  }
  failed += t.failed;
  passed += t.passed;
}
await browser.close();
server?.kill();
console.log(`\n${passed} ok, ${failed} błędów`);
process.exit(failed ? 1 : 0);
