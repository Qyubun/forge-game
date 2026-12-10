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

export const flows = [mineFlow, furnaceFlow, alloyFlow];
