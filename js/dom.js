// Malutkie renderowanie: szablon tekstowy + podmiana tylko tego, co się zmieniło.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function morph(root, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  kids(root, t.content);
}

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-k') : null);
const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

function kids(a, b) {
  const keyed = new Map();
  for (const c of a.childNodes) { const k = keyOf(c); if (k) keyed.set(k, c); }
  let cur = a.firstChild;
  for (const want of [...b.childNodes]) {
    const k = keyOf(want);
    let have = k ? keyed.get(k) : cur;
    if (have && same(have, want)) {
      if (have !== cur) a.insertBefore(have, cur); else cur = cur.nextSibling;
      node(have, want);
    } else a.insertBefore(want, cur);
  }
  while (cur) { const n = cur.nextSibling; cur.remove(); cur = n; }
}

function node(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'open' && !(a.hasAttribute('data-keep') && name === 'style')) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.hasAttribute('data-keep')) return;
  if (a.nodeName === 'INPUT' || a.nodeName === 'TEXTAREA') {
    if (a.type === 'checkbox') a.checked = b.hasAttribute('checked');
    // Pól, w których ktoś pisze, nie ruszamy.
    return;
  }
  kids(a, b);
}
