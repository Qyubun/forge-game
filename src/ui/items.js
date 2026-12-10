import { METALS, MATERIALS, ITEM_TYPES, ELEMENT_NAMES } from '../core/data.js';
import { h } from './hud.js';

const hex = c => '#' + c.toString(16).padStart(6, '0');

export function entryName(e) {
  if (e.kind === 'ore') return `${METALS[e.metal].name}鉱石`;
  if (e.kind === 'ingot') return `${MATERIALS[e.material].name}${e.dull ? '（なまくら）' : ''}`;
  return `${MATERIALS[e.material].name}の${ITEM_TYPES[e.typeId].name}`;
}
export function entryColor(e) {
  return hex(MATERIALS[e.kind === 'ore' ? e.metal : e.material].color);
}
export function elementTag(el) {
  return el ? h('span', { class: 'el-' + el }, ELEMENT_NAMES[el]) : null;
}
export function entrySub(e) {
  if (e.kind === 'ore') return `鉱石 ×${e.amount}`;
  if (e.kind === 'ingot') return `純度 ${Math.round(e.purity * 100)}%・×${e.amount}`;
  return `硬${e.hardness} 重${e.weight}`;
}
export function itemCard(e, { selected, onClick, extra } = {}) {
  const el = h('button', { class: 'card' + (selected ? ' sel' : ''), 'data-uid': e.uid },
    h('span', { class: 'nm' }, h('span', { class: 'swatch', style: { background: entryColor(e) } }), entryName(e)),
    h('span', { class: 'sub' }, entrySub(e), ' ', e.kind === 'item' ? elementTag(e.element) : null),
    extra ? h('span', { class: 'sub' }, extra) : null,
  );
  if (onClick) el.addEventListener('click', () => onClick(e));
  return el;
}
export { hex };
