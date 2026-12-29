// v.0.3.0 2026-12-29 | Skills: jobs in plain words. This is where the assistant becomes yours.
import { api, button, confirmBox, dialog, field, guard, h, lines, mic, select, show, toast } from './ui.js';
import { hhmm } from './planner.js';
import { go, on } from './state.js';
import { cardList, did } from './cards.js';
import { readFile } from './files.js';

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function dayPicker(chosen) {
  const set = new Set(chosen), box = h('div', { class: 'daypick', role: 'group', 'aria-label': 'Days' }, DAYS.slice(1).map((d, i) => h('button', { type: 'button', 'aria-pressed': String(set.has(i + 1)), onclick: (e) => { const n = i + 1; if (set.has(n)) set.delete(n); else set.add(n); e.currentTarget.setAttribute('aria-pressed', String(set.has(n))); } }, d)));
  return { box, value: () => [...set].sort() };
}
function edit(s, redraw) {
  const f = { name: h('input', { value: s.name || '', maxlength: 60, placeholder: 'Client follow-up' }), about: h('input', { value: s.about || '', maxlength: 300, placeholder: 'Use when I finished a client meeting' }), ask: h('input', { value: s.ask || '', maxlength: 300, placeholder: 'Paste my notes of the client meeting' }), steps: h('textarea', { rows: 9, value: s.steps || '', placeholder: '1. Read what we agreed in my notes.\n2. Write a thank-you email with the agreed points.\n3. Propose a task to check in one week.' }), hour: select([['', 'Only when I ask'], ...Array.from({ length: 24 }, (_, i) => [i, `At ${hhmm(i * 60)}`])], s.hour ?? '') };
  const days = dayPicker((s.days || '12345').split('').map(Number)), dayField = h('div', { class: 'field', hidden: s.hour == null }, h('span', { class: 'label' }, 'On these days'), days.box), hourField = field('Run by itself', f.hour);
  const fit = () => { hourField.hidden = !!f.ask.value.trim(); dayField.hidden = hourField.hidden || f.hour.value === ''; };
  f.ask.addEventListener('input', fit); fit();
  f.hour.addEventListener('change', fit);
  const d = dialog(s.id ? 'Change skill' : 'New skill', [field('Name', f.name), field('When should it be used?', f.about, 'One sentence. The assistant picks the skill by this.'), field('What do you give it?', f.ask, 'For example notes, an email or a list. Leave empty if it only needs your tasks.'), field('Steps', f.steps, 'Write them as for a new colleague: what to look at, what to make, how it should look.'), hourField, dayField],
    [button('Save skill', async () => { await api(s.id ? `/skills/${s.id}` : '/skills', { name: f.name.value, about: f.about.value, ask: f.ask.value, steps: f.steps.value, hour: f.hour.value === '' || f.ask.value.trim() ? null : Number(f.hour.value), days: days.value().join('') }, s.id ? 'PUT' : 'POST'); d.close(); toast('Skill saved'); redraw(); }, 'main'),
      s.id && button('Delete', () => confirmBox('Delete this skill?', `"${s.name}" is erased and cannot be brought back.`, 'Delete skill', async () => { await api(`/skills/${s.id}`, {}, 'DELETE'); d.close(); redraw(); }), 'plain danger-text')]);
}
const timeText = (s) => (s.waits ? `Starts by itself when you have ${s.waits} open tasks` : `By itself at ${hhmm(s.hour * 60)}, ${s.days === '12345' ? 'Monday to Friday' : s.days === '1234567' ? 'every day' : s.days.split('').map((d) => DAYS[d]).join(', ')}`);

export async function skills(root, id) {
  const list = (await api('/skills')).skills, redraw = () => guard(() => skills(root, id));
  if (id) { const s = list.find((x) => x.id === id); if (s) return use(root, s, redraw); }
  show(root, h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Skills'), h('p', null, 'You give it something, you get something useful back.')), button('New skill', () => edit({}, redraw), 'main')),
    h('ul', { class: 'skills' }, list.map((s) => h('li', null, h('div', null, h('h2', null, s.name), h('p', null, s.about), s.hour != null && h('p', { class: 'timed' }, timeText(s))),
      h('div', { class: 'actions' }, button('Use', () => go(`skills/${s.id}`), 'main small'), button('Change', () => edit(s, redraw), 'plain small'))))));
}

/** One skill: what you give on top, what you get below. */
function use(root, s, redraw) {
  const box = h('textarea', { class: 'give', rows: s.ask ? 9 : 3, placeholder: s.ask ? '' : 'Anything it should know. You can leave this empty.', 'aria-label': 'What you give' }), out = h('div', { class: 'note-out', 'aria-live': 'polite' });
  const file = h('input', { type: 'file', accept: '.txt,.vtt,.srt,.md,.csv,.docx,text/plain', hidden: true });
  const take = (f) => guard(async () => { const t = await readFile(f); box.value = (box.value ? box.value.trimEnd() + '\n\n' : '') + t; box.focus(); toast(`${f.name} is in the box`); });
  file.addEventListener('change', () => { if (file.files[0]) take(file.files[0]); file.value = ''; });
  box.addEventListener('dragover', (e) => e.preventDefault());
  box.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); take(f); } });
  const tip = h('div', { class: 'tip', hidden: true }), words = () => box.value.trim().split(/\s+/).filter(Boolean).length;
  box.addEventListener('input', () => { tip.hidden = true; });
  show(root, h('header', { class: 'page-head' }, h('div', null, button('All skills', () => go('skills'), 'plain back'), h('h1', null, s.name), h('p', null, s.ask || 'It uses your tasks and your plan. You do not have to give it anything.')), button('Change', () => edit(s, redraw), 'plain')),
    box, tip, h('div', { class: 'actions' }, button('Start', async (b) => {
      const given = box.value;
      if (s.short && words() > 0 && words() < 15 && tip.hidden) { show(tip, h('p', null, s.short), h('p', { class: 'hint' }, 'Press Start again if this is all there is.')); tip.hidden = false; box.focus(); return; }
      b.textContent = 'Working on it';
      try {
        const r = await api(`/skills/${s.id}/use`, { input: given });
        show(out, h('h2', null, 'Result'), lines(r.text), cardList(r.cards), did(r.steps, given), h('div', { class: 'actions' }, button('Done with this', async () => { await api(`/prepared/${r.id}/done`, {}); show(out); box.value = ''; toast('Finished. Saved tasks stay.'); }, 'small')), h('p', { class: 'hint' }, 'You also find this under Today until you are done with it.'));
        out.scrollIntoView({ behavior: 'smooth' });
      } finally { b.textContent = 'Start'; }
    }, 'main'), s.example && button('Try an example', () => { box.value = s.example; tip.hidden = true; show(out); box.focus(); }), button('Add a file', () => file.click()), on('voice') && mic(box)), file, out);
}
