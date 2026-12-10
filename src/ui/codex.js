import { METALS, ALLOYS, MATERIALS, ITEM_TYPES, ELEMENT_NAMES } from '../core/data.js';
import { codexGoal } from '../core/day.js';
import { h } from './hud.js';
import { hex } from './items.js';

export function codexBody(state) {
  const found = id => !!state.codex.materials[id];
  const card = m => {
    const known = found(m.id);
    let sub = '';
    if (known) sub = `硬${m.hard} 重${m.weight}${m.element ? ' ' + ELEMENT_NAMES[m.element] : ''}`;
    else if (ALLOYS[m.id] && !m.hidden && found(m.a)) sub = `${MATERIALS[m.a].name}＋？`;
    return h('div', { class: 'card' + (known ? '' : ' unk') },
      h('span', { class: 'nm' }, h('span', { class: 'swatch', style: { background: known ? hex(m.color) : '#333' } }), known ? m.name : '？？？'),
      h('span', { class: 'sub' }, sub || (m.legendary ? '伝説の金属' : '未発見')));
  };
  const goal = codexGoal();
  const have = goal.filter(found).length;
  const types = Object.values(ITEM_TYPES);
  const mats = Object.keys(MATERIALS).filter(found);
  const table = h('table', { class: 'items' },
    h('tr', {}, h('th', {}, ''), types.map(t => h('th', {}, t.name))),
    mats.map(id => h('tr', {}, h('td', {}, MATERIALS[id].name), types.map(t => h('td', {}, state.codex.items[`${id}:${t.id}`] ? '✓' : '')))));
  return h('div', {},
    h('p', { class: 'info' }, `素材 ${have} / ${goal.length}`),
    h('div', { class: 'codex' }, Object.values(METALS).map(card)),
    h('p', { class: 'info', style: { marginTop: '10px' } }, '合金'),
    h('div', { class: 'codex' }, Object.values(ALLOYS).map(card)),
    mats.length ? h('p', { class: 'info', style: { marginTop: '10px' } }, '作った武具') : null,
    mats.length ? table : null,
  );
}
