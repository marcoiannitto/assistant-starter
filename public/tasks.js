// v.0.1.0 2026-12-29 | All tasks in one list.
import { api, button, guard, h, minutes, niceDay, show } from './ui.js';
import { addDays, hhmm } from './planner.js';
import { areaColour, S } from './state.js';
import { finish, taskBox } from './taskbox.js';

let area = '', done = false;
export async function tasks(root) {
  const redraw = () => guard(() => tasks(root)), list = (await api(`/tasks${done ? '?done=1' : ''}`)).tasks.filter((t) => !area || t.area === area);
  const now = new Date().toLocaleDateString('en-CA', { timeZone: S.profile.timezone }), week = addDays(now, 7);
  const groups = done ? [['Finished', list]] : [['Late', list.filter((t) => t.due && t.due < now)], ['Today', list.filter((t) => t.due === now)], ['Next 7 days', list.filter((t) => t.due > now && t.due <= week)], ['Later', list.filter((t) => t.due > week)], ['No date', list.filter((t) => !t.due)]];
  const row = (t) => h('li', { class: 'task', css: { '--area': areaColour(t.area) } },
    done ? null : h('button', { type: 'button', class: 'tick', 'aria-label': `Mark done: ${t.title}`, onclick: () => guard(() => finish(t, redraw)) }),
    h('button', { type: 'button', class: 'task-text', onclick: () => taskBox(t, redraw) }, h('strong', null, t.title), h('span', { class: 'facts' }, [t.area, t.due && `${niceDay(t.due, now)}${t.start != null ? ` at ${hhmm(t.start)}` : ''}`, minutes(t.minutes), t.priority === 'High' && 'High priority'].filter(Boolean).map((x) => h('span', null, x)))),
    done && button('Reopen', async () => { await api(`/tasks/${t.id}`, { status: 'open' }, 'PATCH'); redraw(); }, 'plain small'));
  show(root, h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Tasks')), button('Add task', () => taskBox({ area }, redraw), 'main')),
    h('div', { class: 'days', role: 'group', 'aria-label': 'Filter' }, ['', ...S.profile.areas].map((a) => h('button', { type: 'button', 'aria-pressed': String(area === a), onclick: () => { area = a; redraw(); } }, a || 'All')), h('button', { type: 'button', 'aria-pressed': String(done), onclick: () => { done = !done; redraw(); } }, 'Finished')),
    list.length ? groups.filter((g) => g[1].length).map(([n, l]) => h('section', { class: `group${n === 'Late' ? ' late' : ''}` }, h('h2', null, n, ' ', h('span', { class: 'count' }, String(l.length))), h('ul', { class: 'list' }, l.map(row))))
      : h('p', { class: 'quiet' }, done ? 'Nothing finished yet.' : 'No tasks here. Add one, or tell your assistant in the chat.'));
}
