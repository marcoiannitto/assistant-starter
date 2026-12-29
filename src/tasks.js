// v.0.2.0 2026-12-29 | Tasks and the plan. Every change goes through here, whoever makes it: you, the chat or a skill.
import { all, id, one, Oops, stamp } from './db.js';
import { hhmm, localNow, toMin } from './clock.js';
import { planDays } from '../public/planner.js';

export const PRIORITIES = ['High', 'Medium', 'Low'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const goodDate = (d) => DATE.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

/** Checks the fields of a task. Only the fields that were given come back. Throws a sentence a person (and the AI) can act on. */
export function cleanTask(t, profile, isNew) {
  const out = {};
  if (isNew || 'title' in t) { out.title = String(t.title ?? '').trim().slice(0, 200); if (!out.title) throw new Oops('A task needs a title.'); }
  if ('detail' in t) out.detail = String(t.detail ?? '').trim().slice(0, 2000) || null;
  if ('area' in t || isNew) { const a = profile.areas.find((x) => x.toLowerCase() === String(t.area ?? '').trim().toLowerCase()); if (t.area && !a) throw new Oops(`Area must be one of: ${profile.areas.join(', ')}.`); out.area = a || null; }
  if ('priority' in t || isNew) { out.priority = t.priority || 'Medium'; if (!PRIORITIES.includes(out.priority)) throw new Oops('Priority must be High, Medium or Low.'); }
  if ('due' in t || isNew) { out.due = t.due || null; if (out.due && !goodDate(out.due)) throw new Oops(`"${t.due}" is not a real date. Use YYYY-MM-DD.`); }
  if ('start' in t || isNew) {
    out.start = t.start == null || t.start === '' ? null : typeof t.start === 'number' ? t.start : toMin(t.start);
    if (t.start != null && t.start !== '' && (out.start == null || out.start < 0 || out.start > 1439)) throw new Oops(`"${t.start}" is not a real time. Use HH:MM, 24 hours.`);
  }
  if ('minutes' in t || isNew) { out.minutes = Math.round(Number(t.minutes || 30)); if (!(out.minutes >= 5 && out.minutes <= 2400)) throw new Oops('Time needed must be between 5 minutes and 40 hours.'); }
  if ('status' in t) { if (!['open', 'done'].includes(t.status)) throw new Oops('Status must be open or done.'); out.status = t.status; }
  if (isNew && out.start != null && !out.due) throw new Oops('A task with a start time also needs a day.');
  return out;
}

export const insertTask = (env, t) => { const now = stamp(); return env.DB.prepare('INSERT INTO tasks (id, title, detail, area, priority, due, start, minutes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
  .bind(t.id, t.title, t.detail ?? null, t.area, t.priority, t.due, t.start, t.minutes, now, now); };
export function updateTask(env, taskId, f) {
  const set = { ...f, updated_at: stamp() };
  if (f.status) set.done_at = f.status === 'done' ? stamp() : null;
  const keys = Object.keys(set); // names come from cleanTask, never from outside
  return env.DB.prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(set), taskId);
}
export const getTask = async (env, taskId) => { const t = await one(env, 'SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL', taskId); if (!t) throw new Oops('That task no longer exists.', 404); return t; };
export const openTasks = (env) => all(env, "SELECT * FROM tasks WHERE status = 'open' AND deleted_at IS NULL ORDER BY due IS NULL, due, created_at LIMIT 500");
export const newTask = async (env, input, profile) => { const t = { id: id(), ...cleanTask(input, profile, true) }; await insertTask(env, t).run(); return getTask(env, t.id); };

/** What a plan is made of. The app on the device plans with this, so the server has little to do (the free plan counts every millisecond). */
export async function planInput(env, profile) {
  const now = localNow(profile.timezone);
  const [tasks, events] = await Promise.all([openTasks(env), all(env, 'SELECT title, day, start_min AS start, end_min AS end, all_day, place FROM events WHERE day >= ? ORDER BY day, start_min LIMIT 400', now.day)]);
  return { now, tasks, events };
}
/** The finished plan, for the AI. */
export async function planOf(env, profile, days = 7) { const x = await planInput(env, profile); return planDays({ ...x, hours: profile, days }); }

/** One line per task, for the AI. */
export const line = (t, tz = 'UTC') => `[${t.id}] ${t.title} | ${t.area || 'no area'} | ${t.priority} | ${t.due ? `due ${t.due}${t.start != null ? ` at ${hhmm(t.start)}` : ''}` : 'no date'} | ${t.minutes} min${t.status === 'done' ? ` | done on ${localNow(tz, new Date(t.done_at)).day}` : ''}${t.detail ? ` | ${t.detail.slice(0, 160)}` : ''}`;
export const planText = (p) => p.days.map((d) => `${d.day}: ${d.items.filter((i) => i.kind !== 'lunch').map((i) => `${hhmm(i.start)}-${hhmm(i.end)} ${i.title}${i.parts ? ` (part ${i.part} of ${i.parts})` : ''}${i.late ? ' (after its deadline)' : ''}`).join('; ') || 'nothing planned'}. Free: ${d.free} min`).join('\n')
  + (p.noRoom.length ? `\nDoes not fit in these days: ${p.noRoom.map((n) => `${n.title} (${n.missing} min)`).join('; ')}` : '') + (p.clashes.length ? `\nAt the same time: ${p.clashes.map((c) => `${c.day} ${c.a} and ${c.b}`).join('; ')}` : '');
