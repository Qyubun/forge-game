// End-to-end smoke test: serves the folder, drives the game in Chromium, fails on any console error.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PORT = 8123;
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const server = spawn('python3', ['-m', 'http.server', String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));

const errors = [];
let failed = false;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

function check(cond, msg) {
  if (!cond) { failed = true; console.log('FAIL:', msg); } else console.log('ok  :', msg);
}
const G = (fn, arg) => page.evaluate(fn, arg);
const scene = () => G(() => window.__game.scene());
const wait = ms => page.waitForTimeout(ms);
async function clickBtn(label) {
  await page.locator('button', { hasText: label }).first().click();
  await wait(1000);
}

export const steps = [];

try {
  await page.goto(`http://localhost:${PORT}/?fresh=1`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 15000 });
  check(await G(() => window.__game.getState().day) === 1, 'starts on day 1');

  // ---- Task 6: navigation and resize
  await page.locator('#nav button', { hasText: '工房' }).click(); await wait(1000);
  check(await scene() === 'workshop', 'nav to workshop');
  await page.locator('#nav button', { hasText: '店' }).click(); await wait(1000);
  check(await scene() === 'shop', 'nav to shop');
  await page.locator('#nav button', { hasText: '鉱山' }).click(); await wait(1000);
  check(await scene() === 'mine', 'nav to mine');
  await page.screenshot({ path: OUT + 'portrait.png' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await wait(500);
  check(await G(() => document.querySelector('canvas').clientWidth) === 1280, 'canvas resizes to 1280');
  await page.screenshot({ path: OUT + 'resize.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await wait(300);

  const extra = process.env.SMOKE_ONLY_SHELL ? [] : (await import('./flows.mjs')).flows;
  for (const f of extra) await f({ page, G, check, wait, clickBtn, scene, OUT });
} catch (e) {
  failed = true;
  console.log('FAIL: exception', e);
}

check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
