// v.0.1.0 2026-12-29 | The form to add or change one task. The same form for a task, a card and a quick add.
import { api, button, dialog, field, h, select, toast, times } from './ui.js';
import { S } from './state.js';

const TIMES = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];
const nice = (m) => (m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}`);

/** `save(fields)` does the saving. Without it the task is saved on the server. */
export function taskBox(t, done, save) {
  const isNew = !t.id;
  const f = {
    title: h('input', { value: t.title || '', maxlength: 200, required: true }), detail: h('textarea', { rows: 3, value: t.detail || '' }),
    area: select([['', 'No area'], ...S.profile.areas], t.area), priority: select(['High', 'Medium', 'Low'], t.priority || 'Medium'),
    due: h('input', { type: 'date', value: t.due || '' }), start: select([['', 'Any time'], ...times(15), ...(t.start != null && t.start % 15 ? [[t.start, `${Math.floor(t.start / 60)}:${String(t.start % 60).padStart(2, '0')}`]] : [])], t.start ?? ''),
    minutes: select([...new Set([...TIMES, t.minutes || 30])].sort((a, b) => a - b).map((m) => [m, m % 30 && m > 60 ? `${m} minutes` : nice(m)]), t.minutes || 30),
  };
  const read = () => ({ title: f.title.value, detail: f.detail.value, area: f.area.value, priority: f.priority.value, due: f.due.value || null, start: f.start.value === '' ? null : Number(f.start.value), minutes: Number(f.minutes.value) });
  const d = dialog(isNew && !save ? 'New task' : 'Task', [
    field('What', f.title), field('Details', f.detail),
    h('div', { class: 'row' }, field('Area', f.area), field('Priority', f.priority)),
    h('div', { class: 'row' }, field('Day', f.due), field('Fixed time', f.start), field('Time needed', f.minutes)),
    h('p', { class: 'hint' }, 'Without a fixed time, the app finds a moment for it.'),
  ], [
    button('Save task', async () => { const r = save ? await save(read()) : isNew ? (await api('/tasks', read())).task : (await api(`/tasks/${t.id}`, read(), 'PATCH')).task; d.close(); if (!save) toast('Task saved'); done?.(r); }, 'main'),
    !isNew && button('Delete', async () => { await api(`/tasks/${t.id}`, {}, 'DELETE'); d.close(); toast('Task deleted', async () => { await api(`/tasks/${t.id}/restore`, {}); done?.(); }); done?.(); }, 'plain danger-text'),
  ]);
  if (isNew) f.title.focus();
}
export async function finish(t, done) {
  await api(`/tasks/${t.id}`, { status: 'done' }, 'PATCH');
  toast(`Done: ${t.title}`, async () => { await api(`/tasks/${t.id}`, { status: 'open' }, 'PATCH'); done(); });
  done();
}
