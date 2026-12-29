// v.0.1.0 2026-12-29 | Skills: jobs in plain words. This is where the assistant becomes yours.
import { api, button, confirmBox, dialog, field, guard, h, select, show, toast } from './ui.js';
import { hhmm } from './planner.js';
import { go } from './state.js';

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function dayPicker(chosen) {
  const set = new Set(chosen), box = h('div', { class: 'daypick', role: 'group', 'aria-label': 'Days' }, DAYS.slice(1).map((d, i) => h('button', { type: 'button', 'aria-pressed': String(set.has(i + 1)), onclick: (e) => { const n = i + 1; if (set.has(n)) set.delete(n); else set.add(n); e.currentTarget.setAttribute('aria-pressed', String(set.has(n))); } }, d)));
  return { box, value: () => [...set].sort() };
}
function edit(s, redraw) {
  const f = { name: h('input', { value: s.name || '', maxlength: 60, placeholder: 'Client follow-up' }), about: h('input', { value: s.about || '', maxlength: 300, placeholder: 'Use when I finished a client meeting' }), steps: h('textarea', { rows: 9, value: s.steps || '', placeholder: '1. Ask me what we agreed.\n2. Write a thank-you email with the agreed points.\n3. Propose a task to check in one week.' }), hour: select([['', 'Only when I ask'], ...Array.from({ length: 24 }, (_, i) => [i, `At ${hhmm(i * 60)}`])], s.hour ?? '') };
  const days = dayPicker((s.days || '12345').split('').map(Number)), dayField = h('div', { class: 'field', hidden: s.hour == null }, h('span', { class: 'label' }, 'On these days'), days.box);
  f.hour.addEventListener('change', () => { dayField.hidden = f.hour.value === ''; });
  const d = dialog(s.id ? 'Change skill' : 'New skill', [field('Name', f.name), field('When should it be used?', f.about, 'One sentence. The assistant picks the skill by this.'), field('Steps', f.steps, 'Write them as for a new colleague: what to look at, what to make, how it should look.'), field('Run by itself', f.hour), dayField],
    [button('Save skill', async () => { await api(s.id ? `/skills/${s.id}` : '/skills', { name: f.name.value, about: f.about.value, steps: f.steps.value, hour: f.hour.value === '' ? null : Number(f.hour.value), days: days.value().join('') }, s.id ? 'PUT' : 'POST'); d.close(); toast('Skill saved'); redraw(); }, 'main'),
      s.id && button('Delete', () => confirmBox('Delete this skill?', `"${s.name}" is erased and cannot be brought back.`, 'Delete skill', async () => { await api(`/skills/${s.id}`, {}, 'DELETE'); d.close(); redraw(); }), 'plain danger-text')]);
}
export async function skills(root) {
  const redraw = () => guard(() => skills(root)), list = (await api('/skills')).skills;
  show(root, h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Skills'), h('p', null, 'Jobs your assistant knows how to do. Change them, or write your own.')), button('New skill', () => edit({}, redraw), 'main')),
    h('ul', { class: 'skills' }, list.map((s) => h('li', null, h('div', null, h('h2', null, s.name), h('p', null, s.about), s.hour != null && h('p', { class: 'timed' }, `By itself at ${hhmm(s.hour * 60)}, ${s.days === '12345' ? 'Monday to Friday' : s.days === '1234567' ? 'every day' : s.days.split('').map((d) => DAYS[d]).join(', ')}`)),
      h('div', { class: 'actions' }, button('Run now', async (b) => { b.textContent = 'Working on it'; try { await api(`/skills/${s.id}/run`, {}); toast(`${s.name} is ready`); go('today'); } finally { b.textContent = 'Run now'; } }, 'small'), button('Change', () => edit(s, redraw), 'plain small'))))));
}
