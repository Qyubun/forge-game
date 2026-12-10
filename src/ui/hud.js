import { tween, easeOutCubic } from '../fx/tween.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

export function createHud(audio) {
  const top = document.getElementById('top');
  const nav = document.getElementById('nav');
  const panel = document.getElementById('panel');
  const toasts = document.getElementById('toasts');
  const modalEl = document.getElementById('modal');
  const tipEl = document.getElementById('tip');
  let locked = false;

  function btn(label, onClick, { primary, disabled, big, id, title } = {}) {
    const b = h('button', { class: [primary && 'primary', big && 'big'].filter(Boolean).join(' '), disabled: !!disabled, id, title });
    b.append(...(Array.isArray(label) ? label : [label]));
    b.addEventListener('click', ev => {
      if (locked || b.disabled) return;
      audio.unlock();
      audio.play('click');
      onClick(ev);
    });
    return b;
  }

  return {
    h, btn,
    get locked() { return locked; },
    lock(v) { locked = !!v; document.body.classList.toggle('locked', locked); },
    setTop(nodes) { top.replaceChildren(...nodes); },
    setNav(nodes) { nav.replaceChildren(...nodes); },
    panel(...nodes) { panel.replaceChildren(...nodes); panel.scrollTop = 0; return panel; },
    get panelEl() { return panel; },
    toast(text, kind = '') {
      const t = h('div', { class: 'toast ' + kind }, text);
      toasts.append(t);
      setTimeout(() => t.remove(), 1900);
    },
    tip(text) {
      if (!text) { tipEl.hidden = true; return; }
      tipEl.textContent = text; tipEl.hidden = false;
    },
    modal({ title, body, buttons = ['OK'] }) {
      return new Promise(resolve => {
        const bodyEl = h('div', { class: 'body' });
        if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.append(body);
        const row = h('div', { class: 'row' }, buttons.map((b, i) => {
          const spec = typeof b === 'string' ? { label: b } : b;
          const el = h('button', { class: spec.primary || (i === buttons.length - 1 && buttons.length === 1) ? 'primary' : '' }, spec.label);
          el.addEventListener('click', () => { audio.play('click'); modalEl.hidden = true; resolve(i); });
          return el;
        }));
        modalEl.replaceChildren(h('div', { class: 'dialog', role: 'dialog' }, h('h3', {}, title), bodyEl, row));
        modalEl.hidden = false;
      });
    },
    get modalOpen() { return !modalEl.hidden; },
    countUp(el, from, to, sec = 0.6, fmt = v => Math.round(v).toLocaleString()) {
      return tween(from, to, sec, easeOutCubic, v => { el.textContent = fmt(v); });
    },
  };
}
