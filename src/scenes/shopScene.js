import * as THREE from 'three';
import { toon, cyl } from './world.js';
import { buildShape } from './anvilScene.js';
import { MATERIALS, ITEM_TYPES, ELEMENT_NAMES, RANKS, TOOLS, CONST } from '../core/data.js';
import { sell, sellPrice, sellFromShelf, deliver, fits, display, undisplay, buyTool, buyFuel, nextToolLevel } from '../core/shop.js';
import { endDay, rentFor, checkEnding, ensureOrders, codexGoal } from '../core/day.js';
import { rankOf, newState, storeCap } from '../core/state.js';
import { itemCard, entryName, elementTag } from '../ui/items.js';
import { tween, easeOutBack, easeInQuad, sleep } from '../fx/tween.js';

export function createShopScene(ctx) {
  const { world, hud, audio, juice } = ctx;
  const root = world.places.shop;
  const shelfGroup = new THREE.Group();
  root.add(shelfGroup);
  const counterGroup = new THREE.Group();
  counterGroup.position.copy(root.userData.counterPos).add(new THREE.Vector3(0, 0.15, 0));
  root.add(counterGroup);
  let sel = null, t = 0, busy = false;

  function syncShelf() {
    shelfGroup.clear();
    ctx.getState().shelf.forEach((e, i) => {
      const s = buildShape(e.typeId, toon(MATERIALS[e.material].color, { emissive: MATERIALS[e.material].color, emissiveIntensity: 0.12 }));
      s.position.copy(root.userData.slots[i]).add(new THREE.Vector3(0, 0.22, 0));
      s.rotation.set(Math.PI / 2, 0, 0);
      if (e.typeId === 'shield') s.rotation.set(Math.PI / 2, 0, 0);
      s.scale.setScalar(0.9);
      shelfGroup.add(s);
    });
  }
  function syncCounter(e) {
    counterGroup.clear();
    if (!e || e.kind !== 'item') return;
    const s = buildShape(e.typeId, toon(MATERIALS[e.material].color));
    counterGroup.add(s);
    tween(0, 1, 0.35, easeOutBack, v => s.scale.setScalar(v));
  }

  function orderText(o) {
    const parts = [];
    if (o.minHardness != null) parts.push(`硬さ${o.minHardness}以上`);
    if (o.maxWeight != null) parts.push(`重さ${o.maxWeight}以下`);
    if (o.element) parts.push(`${ELEMENT_NAMES[o.element]}属性`);
    return parts.join('・');
  }

  function coinBurst(n) {
    const p = root.localToWorld(root.userData.counterPos.clone());
    for (let i = 0; i < Math.min(12, 3 + n / 40); i++) juice.sparks(p, 4, 0xffd040);
    audio.play('coin');
  }

  function render() {
    const s = ctx.getState();
    if (sel != null && !s.store.find(e => e.uid === sel)) sel = null;
    const e = s.store.find(x => x.uid === sel);
    const days = o => o.deadlineDay - s.day;
    const orders = hud.h('div', { class: 'orders' }, s.orders.map(o => hud.h('div', { class: 'order' + (e && fits(e, o) ? ' ok' : '') },
      hud.h('b', {}, `${ITEM_TYPES[o.typeId].name}がほしい`), hud.h('br'),
      orderText(o), hud.h('br'),
      `報酬 ${o.reward}G・評判+${o.rep}・あと${days(o)}日`)));
    const goods = s.store.slice().sort((a, b) => (a.kind === 'item' ? -1 : 1) - (b.kind === 'item' ? -1 : 1));
    const actions = [];
    if (e) {
      actions.push(hud.btn(`売る（${sellPrice(e)}G）`, () => doSell(e.uid)));
      const fitting = s.orders.filter(o => fits(e, o));
      for (const o of fitting.slice(0, 2)) actions.push(hud.btn(`📜 納める（${o.reward}G）`, () => doDeliver(e.uid, o.id), { primary: true }));
      if (e.kind === 'item') actions.push(hud.btn('🪧 飾る', () => doDisplay(e.uid), { disabled: s.shelf.length >= CONST.SHELF_SLOTS }));
    }
    const shelfCards = s.shelf.map(x => itemCard(x, { extra: '飾り中', onClick: () => shelfMenu(x) }));
    hud.panel(
      hud.h('h2', {}, '🏪 店', hud.h('small', {}, `今夜の家賃 ${rentFor(s)}G`)),
      hud.h('p', { class: 'info' }, '依頼'),
      orders,
      hud.h('p', { class: 'info' }, `品物（${s.store.length}/${storeCap(s)}）`),
      goods.length ? hud.h('div', { class: 'list' }, goods.map(x => itemCard(x, { selected: x.uid === sel, onClick: () => { sel = x.uid === sel ? null : x.uid; syncCounter(s.store.find(y => y.uid === sel)); render(); } }))) : hud.h('p', { class: 'info' }, '売る物がない。'),
      e ? hud.h('div', { class: 'row', style: { marginBottom: '8px' } }, actions) : null,
      s.shelf.length ? hud.h('p', { class: 'info' }, `棚（毎晩 評判が入る）${s.shelf.length}/${CONST.SHELF_SLOTS}`) : null,
      s.shelf.length ? hud.h('div', { class: 'list' }, shelfCards) : null,
      hud.h('div', { class: 'row' },
        hud.btn('🛠 道具屋', openTools),
        hud.btn('🌙 店を閉める', closeDay, { primary: true })),
    );
  }

  function doSell(uid) {
    const s = ctx.getState();
    const got = sell(s, uid);
    if (!got) return;
    coinBurst(got);
    hud.toast(`+${got}G`, 'good');
    sel = null; syncCounter(null);
    ctx.refresh(); ctx.save(); render();
  }
  function doDeliver(uid, orderId) {
    const s = ctx.getState();
    const r = deliver(s, uid, orderId);
    if (!r.ok) return;
    coinBurst(r.reward);
    audio.play('fanfare');
    juice.glow(root.localToWorld(root.userData.counterPos.clone()), 30, 0xffe08a);
    hud.toast(`依頼達成！ +${r.reward}G 評判+${r.rep}`, 'good');
    sel = null; syncCounter(null);
    ctx.refresh(); ctx.save(); render();
  }
  function doDisplay(uid) {
    const s = ctx.getState();
    if (!display(s, uid)) return;
    audio.play('door');
    sel = null; syncCounter(null); syncShelf();
    ctx.save(); render();
  }
  async function shelfMenu(x) {
    const s = ctx.getState();
    const i = await hud.modal({ title: entryName(x), body: `硬さ ${x.hardness}・重さ ${x.weight}${x.element ? '・' + ELEMENT_NAMES[x.element] : ''}<br>価値 ${x.value}G`, buttons: ['そのまま', '棚から下げる', `売る（${x.value}G）`] });
    if (i === 1 && !undisplay(s, x.uid)) hud.toast('倉庫がいっぱい', 'bad');
    if (i === 2) { const got = sellFromShelf(s, x.uid); coinBurst(got); hud.toast(`+${got}G`, 'good'); }
    syncShelf(); ctx.refresh(); ctx.save(); render();
  }

  function openTools() {
    const s = ctx.getState();
    const body = hud.h('div', {});
    const draw = () => {
      body.replaceChildren(
        ...['pickaxe', 'lamp', 'storage'].map(id => {
          const next = nextToolLevel(s, id);
          const lv = s.tools[id];
          const desc = id === 'pickaxe' ? '少ない回数で岩が砕ける' : id === 'lamp' ? `手がかりが見やすく、深く潜れる（〜${(next || TOOLS.lamp.levels[lv - 1]).depth}層）` : `倉庫が広くなる（${(next || TOOLS.storage.levels[lv - 1]).cap}個）`;
          return hud.h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '6px' } },
            hud.h('div', { style: { flex: '2 1 160px', fontSize: '13px' } }, hud.h('b', {}, `${TOOLS[id].name} Lv${lv}`), hud.h('br'), hud.h('span', { class: 'sub', style: { color: 'var(--muted)' } }, desc)),
            hud.btn(next ? `強化 ${next.price}G` : '最大', () => { if (buyTool(s, id)) { audio.play('coin'); ctx.refresh(); ctx.save(); draw(); } else hud.toast('お金が足りない', 'bad'); }, { disabled: !next }));
        }),
        hud.h('div', { class: 'row', style: { alignItems: 'center' } },
          hud.h('div', { style: { flex: '2 1 160px', fontSize: '13px' } }, hud.h('b', {}, `燃料（${s.fuel}）`), hud.h('br'), hud.h('span', { style: { color: 'var(--muted)' } }, '炉と合金で1回1つ使う')),
          hud.btn(`5個 ${CONST.FUEL_PRICE * 5}G`, () => { if (buyFuel(s, 5)) { audio.play('coin'); ctx.refresh(); ctx.save(); draw(); } else hud.toast('お金が足りない', 'bad'); })),
        hud.h('p', { class: 'info', style: { marginTop: '8px' } }, `所持金 ${s.money.toLocaleString()}G`),
      );
    };
    draw();
    hud.modal({ title: '🛠 道具屋', body, buttons: ['閉じる'] });
  }

  async function closeDay() {
    if (busy) return;
    const s = ctx.getState();
    const r = endDay(s);
    if (r.status === 'mustSell') {
      audio.play('fail');
      await hud.modal({ title: '家賃が足りない', body: `今夜の家賃は <b>${r.rent}G</b>。手持ちは ${s.money}G。<br>${s.store.length || s.shelf.length ? '何か売ってお金を作ろう。' : ''}${r.minePending ? '<br>今日はまだ鉱山に行ける。掘って、作って、売ろう。' : ''}`, buttons: ['わかった'] });
      return;
    }
    if (r.status === 'gameOver') {
      audio.play('fail');
      const found = codexGoal().filter(id => s.codex.materials[id]).length;
      await hud.modal({ title: '閉店…', body: `家賃を払えず、店をたたむことになった。<br><br>営業日数 <b>${s.day}日</b><br>評判 <b>${RANKS[rankOf(s)].name}</b>（${s.rep}）<br>図鑑 <b>${found}/${codexGoal().length}</b>`, buttons: ['最初から'] });
      ctx.restart();
      return;
    }
    busy = true;
    hud.lock(true);
    juice.flash('#000', 1);
    await sleep(500);
    hud.lock(false);
    busy = false;
    hud.toast(`${s.day}日目の朝。家賃 ${r.rent}G を払った`);
    for (const ev of r.events) {
      if (ev.type === 'rankUp') {
        audio.play('fanfare');
        await hud.modal({ title: `評判が上がった！「${RANKS[ev.rank].name}」`, body: `より深い層（〜${RANKS[ev.rank].depth}層）に入れるようになった。<br>家賃は ${RANKS[ev.rank].rent}G になる。`, buttons: ['よし'] });
      }
    }
    const ending = checkEnding(s);
    if (ending) {
      s.flags.endingSeen = true;
      audio.play('fanfare');
      juice.flash('#ffe9a8', 0.6);
      await hud.modal({
        title: ending === 'rank' ? '👑 王都の名工' : '📖 図鑑完成',
        body: ending === 'rank'
          ? '王都から使者がやってきた。あなたの名は国中に知れ渡り、<b>王都の名工</b>と呼ばれるようになった。<br><br>おめでとう！このまま店を続けることもできる。'
          : 'すべての素材を見つけ、すべての武具を作り上げた。あなたの<b>図鑑</b>は鍛冶屋たちの宝になった。<br><br>おめでとう！このまま店を続けることもできる。',
        buttons: ['これからも続ける'],
      });
    }
    ctx.refresh(); ctx.save();
    ctx.goto('mine');
  }

  return {
    view: 'shop',
    refreshPanel: render,
    enter() {
      sel = null; syncShelf(); syncCounter(null); render();
      const s = ctx.getState();
      if (!s.flags.tutorial.shop) { s.flags.tutorial.shop = true; hud.tip('依頼の条件に合う武具を納めると報酬が高い。棚に飾ると毎晩評判が上がる。夜には家賃がかかるので注意。'); }
    },
    exit() { hud.tip(null); syncCounter(null); },
    update(dt, real) {
      t += real;
      counterGroup.rotation.y = t * 0.8;
    },
  };
}
