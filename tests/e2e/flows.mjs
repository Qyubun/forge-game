// Per-scene flows, run in order after the shell checks.
async function clickCell(page, G, id) {
  const p = await G(i => window.__game.debug.cellScreenPos(i), id);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(380);
}

async function mineFlow({ page, G, check, wait, scene, OUT }) {
  await G(() => window.__game.goto('mine'));
  await wait(900);
  await G(() => { window.__game.debug.setState({ seed: 12345, stamina: 30 }); window.__game.debug.regenWall(); });
  await wait(300);
  await page.screenshot({ path: OUT + 'mine.png' });

  // Tired check
  await G(() => window.__game.debug.setState({ stamina: 0 }));
  await clickCell(page, G, 0);
  const toastText = await G(() => document.getElementById('toasts').textContent);
  check(toastText.includes('体力'), 'no stamina shows a toast');
  await G(() => window.__game.debug.setState({ stamina: 30 }));

  for (let i = 0; i < 40; i++) {
    const st = await G(() => window.__game.getState());
    if (st.mineDay.haul.length > 0 || st.mineDay.done) break;
    const cell = st.mineDay.wall.cells.find(c => !c.revealed);
    if (!cell) break;
    await clickCell(page, G, cell.id);
  }
  const haul = await G(() => window.__game.getState().mineDay.haul.length);
  check(haul > 0, 'clicking cells digs ore');
  await page.screenshot({ path: OUT + 'mine-dug.png' });
  await page.locator('#panel button', { hasText: '引き返す' }).click();
  await wait(1500);
  check(await G(() => window.__game.getState().store.some(e => e.kind === 'ore')), 'leaving puts ore in storage');
  check(await scene() === 'workshop', 'leaving goes to workshop');
}

async function furnaceFlow({ page, G, check, wait, scene, OUT }) {
  await G(() => window.__game.goto('workshop'));
  await wait(900);
  const uid = await G(() => window.__game.debug.addStore({ kind: 'ore', metal: 'iron', amount: 2 }));
  await G(() => window.__game.debug.refreshPanel());
  await page.locator(`#panel [data-uid="${uid}"]`).click();
  await page.locator('#panel button', { hasText: '溶かす' }).click();
  await wait(1000);
  check(await scene() === 'furnace', 'smelt goes to furnace');
  const bellows = page.locator('#panel button', { hasText: 'ふいご' });
  for (let i = 0; i < 80; i++) {
    const f = await G(() => window.__game.debug.furnace());
    if (!f || f.done) break;
    if (f.temp < 62) await bellows.click();
    else await wait(120);
  }
  await page.screenshot({ path: OUT + 'furnace.png' });
  await wait(1200);
  const ingot = await G(() => window.__game.getState().store.find(e => e.kind === 'ingot' && e.material === 'iron'));
  check(ingot && ingot.purity > 0.8, 'smelting gives a good iron ingot (' + (ingot && ingot.purity) + ')');
}

async function alloyFlow({ page, G, check, wait, scene, OUT }) {
  const a = await G(() => window.__game.debug.addStore({ kind: 'ingot', material: 'copper', purity: 1, amount: 1 }));
  const b = await G(() => window.__game.debug.addStore({ kind: 'ingot', material: 'tin', purity: 1, amount: 1 }));
  await G(() => window.__game.goto('workshop'));
  await wait(900);
  await page.locator('#panel button', { hasText: '合金' }).click();
  await wait(1000);
  check(await scene() === 'alloy', 'alloy button goes to alloy');
  await page.locator(`#panel [data-uid="${a}"]`).click();
  await page.locator(`#panel [data-uid="${b}"]`).click();
  await wait(300);
  await G(() => window.__game.debug.pour(0.7, 0.3));
  await wait(300);
  await page.screenshot({ path: OUT + 'alloy.png' });
  await page.locator('#panel button', { hasText: '固める' }).click();
  await wait(1500);
  const st = await G(() => window.__game.getState());
  check(st.store.some(e => e.material === 'bronze'), 'alloy makes bronze');
  check(!!st.codex.materials.bronze, 'bronze is in the codex');
  if (await G(() => !document.getElementById('modal').hidden)) await page.locator('#modal button').first().click();
}

async function anvilFlow({ page, G, check, wait, scene, OUT }) {
  const uid = await G(() => window.__game.debug.addStore({ kind: 'ingot', material: 'iron', purity: 1, amount: 1 }));
  await G(u => window.__game.goto('anvil', { uid: u }), uid);
  await wait(1000);
  check(await scene() === 'anvil', 'goes to anvil');
  await page.locator('#panel button', { hasText: '剣' }).first().click();
  await wait(400);
  for (let i = 0; i < 3; i++) { await G(() => window.__game.debug.perfectHit()); await wait(350); }
  await page.screenshot({ path: OUT + 'anvil.png' });
  await page.locator('#panel button', { hasText: '仕上げる' }).click();
  await wait(1100);
  await G(() => window.__game.debug.quench(true));
  await wait(1800);
  await page.screenshot({ path: OUT + 'quench.png' });
  const sword = await G(() => window.__game.getState().store.find(e => e.kind === 'item' && e.typeId === 'sword'));
  check(sword && Math.abs(sword.quality - 3.6) < 1e-6, 'forged sword has quality 3.6 (' + (sword && sword.quality) + ')');

  // Rapid taps only count once while the hit animation runs
  const uid2 = await G(() => window.__game.debug.addStore({ kind: 'ingot', material: 'iron', purity: 1, amount: 1 }));
  await G(u => window.__game.goto('anvil', { uid: u }), uid2);
  await wait(1000);
  await page.locator('#panel button', { hasText: '剣' }).first().click();
  await wait(400);
  await G(() => { const b = [...document.querySelectorAll('#panel button')].find(x => x.textContent.includes('叩く')); for (let i = 0; i < 4; i++) b.click(); });
  await wait(400);
  check(await G(() => window.__game.debug.forging().hits) === 1, 'rapid taps count as one hit');
}

const sword = (o = {}) => ({ kind: 'item', typeId: 'sword', material: 'iron', purity: 1, quality: 2, hardness: 6, weight: 5, element: null, value: 30, ...o });
async function closeModal(page) {
  for (let i = 0; i < 5; i++) {
    if (!(await page.evaluate(() => !document.getElementById('modal').hidden))) return;
    await page.locator('#modal button').last().click();
    await page.waitForTimeout(500);
  }
}

async function shopFlow({ page, G, check, wait, scene, OUT }) {
  await G(() => window.__game.debug.setState({ money: 1000 }));
  const uid = await G(s => window.__game.debug.addStore(s), sword());
  await G(() => window.__game.goto('shop'));
  await wait(1300);
  check(await scene() === 'shop', 'nav to shop');
  await page.screenshot({ path: OUT + 'shop.png' });
  await page.locator(`#panel [data-uid="${uid}"]`).click();
  await G(() => { const b = [...document.querySelectorAll('#panel button')].find(x => x.textContent.startsWith('売る')); for (let i = 0; i < 3; i++) b.click(); });
  await wait(500);
  check(await G(() => window.__game.getState().money) === 1030, 'selling pays exactly once');

  const uid2 = await G(s => window.__game.debug.addStore(s), sword());
  await G(() => { window.__game.debug.setState({ orders: [{ id: 999, typeId: 'sword', minHardness: 1, reward: 200, rep: 5, deadlineDay: 10 }] }); window.__game.debug.refreshPanel(); });
  await page.locator(`#panel [data-uid="${uid2}"]`).click();
  await page.locator('#panel button', { hasText: '納める' }).first().click();
  await wait(500);
  const st = await G(() => window.__game.getState());
  check(st.rep === 5 && st.money === 1230, 'delivering pays reward and rep');

  // Rent shortfall with goods → must sell
  await G(s => { window.__game.debug.setState({ money: 50 }); window.__game.debug.addStore(s); window.__game.debug.refreshPanel(); }, sword({ value: 100 }));
  await page.locator('#panel button', { hasText: '店を閉める' }).click();
  await wait(600);
  check((await G(() => document.getElementById('modal').textContent)).includes('家賃'), 'rent shortfall asks to sell');
  await closeModal(page);
  check(await G(() => window.__game.getState().day) === 1, 'day does not advance when rent is short');

  // Nothing left → game over
  await G(() => { window.__game.debug.setState({ money: 50, store: [], shelf: [] }); window.__game.debug.refreshPanel(); });
  await page.locator('#panel button', { hasText: '店を閉める' }).click();
  await wait(800);
  check((await G(() => document.getElementById('modal').textContent)).includes('閉店'), 'no money and no goods is game over');
  await page.locator('#modal button', { hasText: '最初から' }).click();
  await wait(1500);
  check(await G(() => window.__game.getState().day) === 1 && await G(() => window.__game.getState().money) === 800, 'restart gives a fresh game');

  // Ending
  await G(() => window.__game.goto('shop'));
  await wait(1300);
  await G(() => { window.__game.debug.setState({ rep: 600, money: 5000 }); window.__game.debug.refreshPanel(); });
  await page.locator('#panel button', { hasText: '店を閉める' }).click();
  await wait(2500);
  check((await G(() => document.getElementById('modal').textContent)).includes('評判が上がった'), 'rank-up is announced');
  await page.locator('#modal button').last().click();
  await wait(600);
  check((await G(() => document.getElementById('modal').textContent)).includes('王都の名工'), 'reaching top rank shows the ending');
  await page.screenshot({ path: OUT + 'ending.png' });
  await closeModal(page);
  await wait(1500);
  check(await G(() => window.__game.getState().day) === 2, 'next day starts after closing');

  // Codex opens
  await page.locator('#top button[title="図鑑"]').click();
  await wait(400);
  check((await G(() => document.getElementById('modal').textContent)).includes('図鑑'), 'codex opens');
  await page.screenshot({ path: OUT + 'codex.png' });
  await closeModal(page);
}

async function reviewFlow({ page, G, check, wait, scene, OUT }) {
  // F1: dig, leave through the shop tab, close the day: the ore must be kept
  await G(() => window.__game.debug.setState({ money: 5000, stamina: 30 }));
  await G(() => window.__game.goto('mine'));
  await wait(1200);
  await G(() => window.__game.debug.regenWall());
  for (let i = 0; i < 40; i++) {
    const st = await G(() => window.__game.getState());
    if (st.mineDay.haul.length > 0 || st.mineDay.done) break;
    const cell = st.mineDay.wall.cells.find(c => !c.revealed);
    if (!cell) break;
    await clickCell(page, G, cell.id);
  }
  const before = await G(() => window.__game.getState().store.filter(e => e.kind === 'ore').length);
  await page.locator('#nav button', { hasText: '店' }).click();
  await wait(1300);
  const after = await G(() => window.__game.getState().store.filter(e => e.kind === 'ore').length);
  check(after > before, 'leaving the mine by tab brings the ore home');
  await page.locator('#panel button', { hasText: '店を閉める' }).click();
  await wait(1500);
  await closeModal(page);
  check(await G(() => window.__game.getState().store.filter(e => e.kind === 'ore').length) === after, 'ore survives closing the day');

  // F2: a damaged save must not freeze the boot screen
  const p2 = await page.context().browser().newPage();
  const errs = [];
  p2.on('pageerror', e => errs.push(String(e)));
  await p2.addInitScript(() => { try { localStorage.setItem('forge-save-v1', JSON.stringify({ version: 1, store: [], money: 10 })); } catch {} });
  await p2.goto(page.url().replace(/\?.*$/, ''));
  let ok = true;
  try { await p2.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 15000 }); } catch { ok = false; }
  check(ok && errs.length === 0, 'a damaged save starts a new game');
  await p2.close();
}

export const flows = [mineFlow, furnaceFlow, alloyFlow, anvilFlow, shopFlow, reviewFlow];
