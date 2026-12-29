// v.0.5.0 2026-12-29 | More: everything you can set.
import { api, button, confirmBox, field, guard, h, show, toast } from './ui.js';
import { go, on, S } from './state.js';
import { profileParts } from './profile.js';
import { brainForm } from './brain.js';
import { syncCalendars } from './today.js';
import { connections, reminders } from './connect.js';

const PAGES = {
  connect: ['Connections', 'Your email and calendar', connections], reminders: ['Reminders', 'Morning message and evening question', reminders],
  me: ['About me', 'Your role, your day, your rules', me], alone: ['What it may do alone', 'Ask first, or go ahead', alone], brain: ['AI brain', 'Claude, ChatGPT, Kimi, private or built-in', brain],
  plugins: ['Plugins', 'Voice, meeting notes, calendar by link', plugins], memory: ['What it remembers', 'Facts you approved', memory], told: ['What the AI is told', 'The full instructions, nothing hidden', told],
  security: ['Devices', 'Where you are logged in', security], data: ['My data', 'Download, bring back, erase', data],
};
const save = async (x) => { S.profile = (await api('/profile', x, 'PUT')).profile; };

export async function more(root, page) {
  if (PAGES[page]) { const body = h('div', { class: 'settings' }); show(root, h('header', { class: 'page-head' }, h('div', null, button('All settings', () => go('more'), 'plain back'), h('h1', null, PAGES[page][0]))), body); return PAGES[page][2](body); }
  show(root, h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'More'))),
    h('ul', { class: 'menu' }, on('notes') && h('li', null, h('button', { type: 'button', onclick: () => go('notes') }, h('strong', null, 'Meeting notes'), h('span', null, 'Write them, turn them into actions'))), Object.entries(PAGES).map(([k, [t, s]]) => h('li', null, h('button', { type: 'button', onclick: () => go(`more/${k}`) }, h('strong', null, t), h('span', null, s))))),
    h('p', { class: 'foot' }, button('Log out', async () => { await api('/logout', {}); location.reload(); }, 'plain'), h('span', { class: 'hint' }, `Version ${S.version}`)));
}
function me(box) { const p = profileParts(S.profile); show(box, p.you, p.day, p.way, h('div', { class: 'actions sticky' }, button('Save changes', async () => { await save(p.read()); toast('Saved'); }, 'main'))); }
function alone(box) {
  const items = [['add_tasks', 'Add tasks', 'New tasks from your own messages are saved at once.'], ['change_tasks', 'Change tasks', 'New dates, priorities and "done" are saved at once.'], ['remember', 'Remember facts about you', 'It writes down what it learns.']];
  show(box, h('p', null, 'At the start it asks before every change. Give it more freedom when you trust it. You can always undo.'), items.map(([k, t, s]) => toggle(t, s, S.profile.alone[k], async (v) => { await save({ alone: { ...S.profile.alone, [k]: v } }); })),
    h('div', { class: 'note' }, h('p', null, 'It always asks first, whatever you choose here:'), h('ul', null, h('li', null, 'to delete something'), h('li', null, 'for work it does in the background'), h('li', null, 'for anything that comes from notes, a calendar or a long pasted text')), h('p', null, 'It can never send, pay or book.')));
}
export function toggle(title, text, value, change) { const i = h('input', { type: 'checkbox', role: 'switch', checked: value }); i.addEventListener('change', () => guard(async () => { try { await change(i.checked); } catch (e) { i.checked = !i.checked; throw e; } })); return h('label', { class: 'toggle' }, h('span', null, h('strong', null, title), h('span', null, text)), i); }

async function brain(box) {
  const slot = h('div'), b = await brainForm(slot, () => brain(box)), limit = h('input', { type: 'number', min: 10, max: 5000, value: b.limit }), n = (x) => Number(x).toLocaleString('en-GB');
  show(box, b.now.locked && h('div', { class: 'warn' }, h('p', null, 'Your key is missing. Paste it again to continue.')), slot, h('h2', null, 'Use this month'), h('p', null, `${n(b.used.calls)} AI calls, ${n(b.used.tokens_in)} tokens read and ${n(b.used.tokens_out)} written. Your provider shows the exact cost.`),
    field('Stop after this many AI calls a day', limit, 'A safety stop. One message needs 1 to 4 calls.'), button('Save limit', async () => { await api('/limit', { limit: limit.value }, 'PUT'); toast('Limit saved'); }),
    b.choices.some((c) => c.hasKey) && [h('h2', null, 'Saved keys'), h('ul', { class: 'plain-list' }, b.choices.filter((c) => c.hasKey).map((c) => h('li', null, c.name, button('Remove key', async () => { await api(`/brain/key/${c.id}`, {}, 'DELETE'); toast('Key removed'); brain(box); }, 'plain small'))))]);
}
async function plugins(box) {
  const { plugins: list } = await api('/plugins'), cal = h('div');
  show(box, h('p', null, 'Switch on what you need. Everything else keeps working without them.'), list.map((p) => [toggle(p.name, p.about, p.on, async (v) => { await api(`/plugins/${p.id}`, { on: v }, 'PUT'); S.plugins = v ? [...S.plugins, p.id] : S.plugins.filter((x) => x !== p.id); window.dispatchEvent(new Event('plugins')); if (p.id === 'calendar') calendarForm(cal); }), p.id === 'calendar' && cal]));
  await calendarForm(cal);
}
async function calendarForm(box) {
  if (!on('calendar')) { show(box); return; }
  const { links } = await api('/calendar'), url = h('input', { type: 'password', autocomplete: 'off', placeholder: 'https://' }), name = h('input', { placeholder: 'Work', maxlength: 40 });
  show(box, h('div', { class: 'sub' }, links.length > 0 && h('ul', { class: 'plain-list' }, links.map((l, i) => h('li', null, h('span', null, h('strong', null, l.name), ` ${l.host}`), button('Disconnect', async () => { await api(`/calendar/links/${i}`, {}, 'DELETE'); await syncCalendars(true); calendarForm(box); }, 'plain small')))),
    h('details', { open: !links.length }, h('summary', null, 'Connect a calendar'),
      h('div', { class: 'how' }, h('p', null, h('strong', null, 'Google: '), 'open Google Calendar on a computer, Settings, choose your calendar on the left, "Integrate calendar", copy the "Secret address in iCal format".'), h('p', null, h('strong', null, 'Outlook: '), 'open Outlook on the web, Settings, Calendar, "Shared calendars", publish your calendar with all details, copy the ICS link.'), h('p', { class: 'hint' }, 'Treat this link like a password: whoever has it can read your calendar. Your company may have switched it off, or may not allow it. Ask first.')),
      h('div', { class: 'row' }, field('Name', name), field('Private link', url)), button('Connect', async () => { await api('/calendar/links', { name: name.value || 'Calendar', url: url.value }); await syncCalendars(true); toast('Calendar connected'); calendarForm(box); }, 'main')),
    links.length > 0 && button('Read again now', async () => { await syncCalendars(true); toast('Calendar is up to date'); }, 'small')));
}
function memory(box) {
  const m = S.profile.memory;
  show(box, h('p', null, m.length ? 'It uses these facts in every answer. Remove what is wrong or old.' : 'Nothing yet. When it learns something lasting about you, it asks if it may remember it.'), h('ul', { class: 'plain-list' }, m.map((t, i) => h('li', null, h('span', null, t), button('Forget', async () => { await save({ memory: m.filter((_, x) => x !== i) }); memory(box); }, 'plain small')))));
}
async function told(box) { const { text } = await api('/instructions'); show(box, h('p', null, 'This goes to the AI with every message, together with your last messages and what it looks up. It is made from your own answers, skills and plugins.'), h('pre', { class: 'told' }, text)); }
async function security(box) {
  const { devices } = await api('/devices');
  show(box, h('ul', { class: 'plain-list' }, devices.map((d) => h('li', null, h('span', null, h('strong', null, d.label), d.me ? ' This device' : ` Last used ${new Date(d.last_seen).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`)))),
    devices.length > 1 && button('Log out all other devices', async () => { await api('/devices/logout-others', {}); toast('Other devices are logged out'); security(box); }),
    h('h2', null, 'Change your password'), h('ol', null, h('li', null, 'Open dash.cloudflare.com and choose your assistant under Workers.'), h('li', null, 'Settings, Variables and secrets, APP_PASSWORD, and give it a new value.'), h('li', null, 'Every device is logged out. Paste your AI key and calendar link again, because they are locked with your password.')));
}
function data(box) {
  const file = h('input', { type: 'file', accept: '.json,application/json' }), pass = h('input', { type: 'password', autocomplete: 'current-password' });
  show(box, h('h2', null, 'Download everything'), h('p', null, 'Tasks, notes, agents, lists, skills, chat and settings in one file. Keep it in a safe place: it is not locked. Keys and calendar links are not in it.'), h('a', { class: 'btn main', href: '/api/export' }, 'Download my data'),
    h('h2', null, 'Bring back a download'), h('p', null, 'This replaces what is in the app now.'), file, h('div', { class: 'actions' }, button('Bring it back', async () => { if (!file.files[0]) throw new Error('Choose the file first.'); let j; try { j = JSON.parse(await file.files[0].text()); } catch { throw new Error('That file is not a download of this app.'); } confirmBox('Replace everything?', 'All tasks, notes and skills in the app are replaced by the ones in the file.', 'Replace everything', async () => { await api('/import', j); location.hash = ''; location.reload(); }); })),
    h('h2', null, 'Erase everything'), h('p', null, 'Empties the app and starts again from the first question. This cannot be undone. Download your data first.'), field('Your password', pass), button('Erase everything', () => confirmBox('Erase everything?', 'All your data in this app is gone for good.', 'Erase everything', async () => { await api('/erase', { password: pass.value }); localStorage.clear(); location.hash = ''; location.reload(); }), 'danger'));
}
