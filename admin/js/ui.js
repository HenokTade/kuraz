// Small DOM helpers. Text always goes in as text nodes (never HTML), because device names and
// models come from phones and book titles from the repo.

/** h('div.card', {onclick}, 'text', child, [children]) */
export function h(tag, attrs, ...kids) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    kids.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}

function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function toast(message, bad = false) {
  const t = h('div.toast' + (bad ? '.bad' : ''), message);
  const box = document.getElementById('toasts');
  box.append(t);
  while (box.children.length > 3) box.firstChild.remove(); // only the latest few
  setTimeout(() => t.remove(), bad ? 7000 : 3500);
}

/** Opens a dialog built by [build(close)]; resolves with what close() was given (undefined when dismissed). */
export function dialog(build) {
  return new Promise((resolve) => {
    const d = h('dialog');
    let done = false;
    const close = (v) => {
      if (done) return;
      done = true;
      d.close();
      d.remove();
      resolve(v);
    };
    d.addEventListener('cancel', (e) => {
      if (d.dataset.busy) e.preventDefault();
      else close(undefined);
    });
    d.append(build(close, d));
    document.body.append(d);
    d.showModal();
    d.querySelector('[autofocus]')?.focus();
  });
}

export function confirmDialog(title, body, action = 'Delete', { danger = true, type } = {}) {
  return dialog((close) => {
    const typed = type ? h('input', { placeholder: type, 'aria-label': `Type ${type} to confirm` }) : null;
    const go = h('button' + (danger ? '.danger' : ''), { type: 'submit', disabled: !!type }, action);
    typed?.addEventListener('input', () => (go.disabled = typed.value.trim() !== type));
    return h('form', { method: 'dialog', onsubmit: (e) => (e.preventDefault(), close(true)) },
      h('h2', title),
      h('div.stack', typeof body === 'string' ? h('p', body) : body,
        type ? h('label.f', h('span', `Type ${type} to confirm`), typed) : null),
      h('div.row.end', { style: 'margin-top:18px' },
        h('button.ghost', { type: 'button', onclick: () => close(false) }, 'Cancel'), go));
  });
}

/** A blocking progress dialog for long actions; returns { set(message, fraction?), close() }. */
export function progress(message) {
  const text = h('p', message);
  const bar = h('progress');
  const d = h('dialog', h('div.body.stack', text, bar, h('p.muted.small', 'Keep this page open until it finishes.')));
  d.dataset.busy = '1';
  d.addEventListener('cancel', (e) => e.preventDefault());
  document.body.append(d);
  d.showModal();
  return {
    set(m, f) {
      text.textContent = m;
      if (f === undefined || f === null) bar.removeAttribute('value');
      else bar.value = f;
    },
    close() {
      d.close();
      d.remove();
    },
  };
}

export const fmtDate = (d) =>
  d ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
export const fmtDateTime = (d) =>
  d ? d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export function ago(d) {
  if (!d) return 'never';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)} days ago`;
  return fmtDate(d);
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function download(name, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
}
