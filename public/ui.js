// v.0.1.0 2026-12-29 | Small building blocks for every page.
import { hhmm } from './planner.js';

/** Makes an element. Text is always text, never HTML, so nothing a stranger writes can run here. */
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'css') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x);
    else if (k === 'value') e.value = v;
    else if (['checked', 'disabled', 'hidden', 'selected', 'open', 'required', 'autofocus'].includes(k)) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return e;
}
export const show = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x != null && x !== false));

export class ApiError extends Error { constructor(m, status) { super(m); this.status = status; } }
export async function api(path, body, method) {
  let res;
  const raw = body instanceof Blob;
  try {
    res = await fetch('/api' + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: body === undefined ? {} : { 'content-type': raw ? body.type || 'audio/webm' : 'application/json' }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  } catch { throw new ApiError('No connection. Check your internet and try again.', 0); }
  if (path.startsWith('/calendar/file') && res.ok) return res.text();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401) window.dispatchEvent(new Event('logged-out')); throw new ApiError(data.error || 'Something went wrong. Try again.', res.status); }
  return data;
}

let timer;
export function toast(text, undo) {
  const t = document.getElementById('toast');
  show(t, h('div', { class: 'toast' }, h('span', null, text), undo && h('button', { onclick: async () => { show(t); await guard(undo); } }, 'Undo')));
  clearTimeout(timer); timer = setTimeout(() => show(t), undo ? 8000 : 4500);
}
/** Runs something and tells the person when it fails. The button is busy meanwhile. */
export async function guard(fn, button) {
  if (button) { if (button.disabled) return; button.disabled = true; button.classList.add('busy'); }
  try { return await fn(); } catch (e) { toast(e.message || 'Something went wrong. Try again.'); if (!(e instanceof ApiError)) console.error(e); } finally { if (button) { button.disabled = false; button.classList.remove('busy'); } }
}
export const button = (text, fn, cls = '') => { const b = h('button', { type: 'button', class: cls }, text); b.addEventListener('click', () => guard(() => fn(b), b)); return b; };

export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), hint && h('span', { class: 'hint' }, hint), input);
export const select = (options, value, props) => h('select', props, options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(v) === String(value ?? '') }, t); }));
export const minutes = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const niceDay = (d, today) => { const n = Math.round((Date.parse(d) - Date.parse(today)) / 86400000); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', ...(Math.abs(n) > 300 ? { year: 'numeric' } : {}) }); };
export const times = (step = 30) => Array.from({ length: 1440 / step }, (_, i) => [i * step, hhmm(i * step)]);
export const lines = (text) => String(text || '').split(/\n{2,}/).map((p) => h('p', null, p.replace(/\*\*(.+?)\*\*/g, '$1').split('\n').flatMap((l, i) => (i ? [h('br'), l] : [l]))));

export function dialog(title, content, actions) {
  const d = h('dialog', { class: 'dialog', 'aria-label': title }, h('div', { class: 'dialog-head' }, h('h2', null, title), h('button', { type: 'button', class: 'plain', 'aria-label': 'Close', onclick: () => d.close() }, 'Close')), h('div', { class: 'dialog-body' }, content), actions && h('div', { class: 'actions' }, actions));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
export const confirmBox = (title, text, yes, fn) => { const d = dialog(title, h('p', null, text), [button(yes, async () => { await fn(); d.close(); }, 'danger'), h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel')]); };

/** Microphone: press to start, press to stop. Adds the words to the box. */
export function mic(box) {
  if (!navigator.mediaDevices || !window.MediaRecorder) return null;
  let rec, stop;
  const b = h('button', { type: 'button', class: 'mic', 'aria-label': 'Speak', 'aria-pressed': 'false' }, 'Speak');
  const label = (t, on) => { b.textContent = t; b.setAttribute('aria-label', t); b.setAttribute('aria-pressed', String(on)); };
  b.addEventListener('click', () => guard(async () => {
    if (rec) { rec.stop(); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { throw new ApiError('The microphone is blocked. Allow it for this site in your browser settings.'); }
    const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t)), parts = [];
    rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = () => guard(async () => {
      clearTimeout(stop); stream.getTracks().forEach((t) => t.stop()); const mime = rec.mimeType; rec = null;
      label('Writing', false);
      try { const { text } = await api('/voice', new Blob(parts, { type: mime })); box.value = (box.value ? box.value.trimEnd() + ' ' : '') + text; box.dispatchEvent(new Event('input')); box.focus(); } finally { label('Speak', false); }
    });
    rec.start(); label('Stop', true);
    stop = setTimeout(() => rec?.stop(), 5 * 60000);
  }));
  return b;
}
