// v.0.5.0 2026-12-29 | Starts the app: log in, first setup, then the pages.
import { api, button, field, guard, h, show } from './ui.js';
import { go, on, S } from './state.js';
import { setup } from './setup.js';
import { today } from './today.js';
import { chat } from './chat.js';
import { tasks } from './tasks.js';
import { skills } from './skills.js';
import { agents } from './agents.js';
import { notes } from './notes.js';
import { more } from './more.js';

const app = document.getElementById('app'), PAGES = { today, chat, tasks, agents, skills, notes, more };
const ICONS = { today: 'M5 4h14v16H5zM5 9h14M9 2v4M15 2v4', chat: 'M4 5h16v11H10l-5 4v-4H4z', tasks: 'M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M4 20h16', agents: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3M15 6h-3v12h3', notes: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', more: 'M4 7h16M4 12h16M4 17h16' };
const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };

function loginPage(ok) {
  if (!ok) { show(app, h('main', { class: 'setup' }, h('h1', null, 'One thing is missing: a password'), h('p', { class: 'lead' }, 'Your assistant is installed, but its password is missing or shorter than 12 characters. It stays closed until you set one.'), h('ol', null, h('li', null, 'Open dash.cloudflare.com and choose your assistant under Workers.'), h('li', null, 'Go to Settings, Variables and secrets.'), h('li', null, 'Add a secret with the name APP_PASSWORD. Use at least 12 characters, for example four random words.'), h('li', null, 'Save, wait a minute, and open this page again.')), button('Try again', () => location.reload(), 'main'))); return; }
  const pass = h('input', { type: 'password', autocomplete: 'current-password', required: true, autofocus: true }), b = button('Log in', async () => { await api('/login', { password: pass.value }); await start(); }, 'main');
  show(app, h('main', { class: 'setup login' }, h('h1', null, 'Your assistant'), h('p', { class: 'lead' }, 'Use the password you made up when you installed it.'), h('form', { onsubmit: (e) => { e.preventDefault(); b.click(); } }, field('Password', pass), b)));
  pass.focus();
}
function frame() {
  const main = h('main', { class: 'page' }), nav = h('nav', { 'aria-label': 'Pages' });
  const links = () => show(nav, h('p', { class: 'brand' }, `${S.profile.name}'s assistant`), ['today', 'chat', 'tasks', 'agents', on('notes') && 'notes', 'more'].filter(Boolean).map((k) => h('a', { href: `#/${k}`, class: k === 'notes' ? 'wide-only' : '', 'aria-current': where()[0].replace('skills', 'agents') === k ? 'page' : null }, icon(ICONS[k]), h('span', null, { today: 'Today', chat: 'Chat', tasks: 'Tasks', agents: 'Agents', notes: 'Notes', more: 'More' }[k]))));
  const where = () => { const [p, sub] = location.hash.replace(/^#\//, '').split('/'); return PAGES[p] ? [p, sub] : ['today']; };
  let turn = 0;
  const open = async () => {
    const [p, sub] = where(), mine = ++turn; links(); document.body.dataset.page = p;
    const fresh = h('main', { class: 'page' }, h('p', { class: 'loading' }, 'Loading'));
    if (main.isConnected) main.replaceChildren(...fresh.childNodes);
    const box = h('div'); 
    try { await PAGES[p](box, sub); } catch (e) { show(box, h('p', { class: 'quiet' }, e.message), button('Try again', open)); }
    if (mine === turn) { main.replaceChildren(box); if (p === 'chat') box.querySelector('.log')?.lastElementChild?.scrollIntoView({ block: 'end' }); else scrollTo(0, 0); }
  };
  show(app, h('div', { class: 'frame' }, nav, main));
  window.onhashchange = () => { document.querySelectorAll('dialog').forEach((d) => d.close()); open(); };
  window.addEventListener('plugins', links);
  return open();
}
async function start() {
  // Back from the login page of Google or Microsoft
  if (new URLSearchParams(location.search).get('back') === 'connect') history.replaceState(null, '', '/#/more/connect');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  Object.assign(S, await api('/start'));
  if (S.ready) return frame();
  return setup(app, async () => { Object.assign(S, await api('/start')); location.hash = '#/chat'; await frame(); });
}
window.addEventListener('logged-out', () => { window.onhashchange = null; loginPage(true); });
guard(async () => {
  try { const r = await api('/hello'); if (r.in) await start(); else loginPage(r.password); } catch (e) { show(app, h('main', { class: 'setup' }, h('h1', null, 'It did not open'), h('p', { class: 'lead' }, e.message), button('Try again', () => location.reload(), 'main'))); }
});
