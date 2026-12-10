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

export const flows = [mineFlow];
