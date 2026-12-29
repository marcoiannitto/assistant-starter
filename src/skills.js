// v.0.1.0 2026-12-29 | Skills: jobs written in plain words. The first five come with the app. Change them or write your own in the app, not here.
import { all, id, one, Oops, put, run, stamp } from './db.js';
import { addDays, dow, localNow } from './clock.js';
import { profileOf } from './profile.js';
import { work } from './agent.js';

export const STARTERS = [
  { name: 'Morning brief', about: 'A short start of the day: what matters today and what to watch.', timed: true,
    steps: `1. Look at today's plan and at the open tasks.
2. Tell me the one thing that matters most today, and why.
3. Name my fixed appointments with their times.
4. Warn me about what is late, or does not fit this week. Propose a new date for at most three of them.
Keep it under 120 words.` },
  { name: 'Prepare my meeting', about: 'Use when I have a meeting and want to walk in prepared.',
    steps: `1. If I did not say which meeting, take the next one in my plan or calendar.
2. Look for earlier notes and open tasks about the same people or topic.
3. Write a draft with: the goal of the meeting, three points to raise, two questions to ask, and what I still have to do before it.
If you know little about it, say so. Do not fill the gaps with guesses.` },
  { name: 'Write an email', about: 'Use when I ask for an email or a message to somebody.',
    steps: `1. If I did not say who it is for or what I want from them, ask me in one question.
2. Write it with write_draft, in my tone. The first line says why I write. One clear request. At most 120 words.
3. If I will need an answer, propose a task to check in 3 working days.` },
  { name: 'Break down a big task', about: 'Use when a task or project is large or vague.',
    steps: `1. Ask me what "done" looks like, unless I already said it.
2. Split it into steps of 30 to 90 minutes. Each step starts with a verb and has a clear result.
3. Propose them as tasks, with dates that work backwards from the deadline.` },
  { name: 'Weekly review', about: 'Use to look back at the week and prepare the next one.',
    steps: `1. Read what I finished in the last 7 days and what is still open.
2. Tell me in three lines: what went well, what is stuck, what I keep moving forward.
3. Propose the three priorities for next week.
4. Propose to delete or move tasks that have waited too long. At most five.` },
];

/** At the end of the setup interview. The morning brief gets a time: the start of the working day. */
export const starterRows = (env, p) => STARTERS.map((s, i) => env.DB.prepare('INSERT OR IGNORE INTO skills (id, name, about, steps, days, hour, created_at) VALUES (?,?,?,?,?,?,?)')
  .bind(`starter-${i + 1}`, s.name, s.about, s.steps, s.timed ? p.days.join('') : '', s.timed ? Math.max(0, Math.floor(p.start / 60) - 1) : null, new Date(Date.now() + i).toISOString()));

export function cleanSkill(s) {
  const out = { name: String(s.name || '').trim().slice(0, 60), about: String(s.about || '').trim().slice(0, 300), steps: String(s.steps || '').trim().slice(0, 6000),
    days: [...new Set(String(s.days || '').replace(/[^1-7]/g, ''))].sort().join(''), hour: s.hour === null || s.hour === '' || s.hour === undefined ? null : Number(s.hour) };
  if (!out.name) throw new Oops('Give the skill a name.');
  if (!out.about) throw new Oops('Say when the assistant should use this skill.');
  if (out.steps.length < 10) throw new Oops('Write the steps, as you would explain them to a new colleague.');
  if (out.hour !== null && !(Number.isInteger(out.hour) && out.hour >= 0 && out.hour <= 23)) throw new Oops('Choose a full hour.');
  if (out.hour === null || !out.days) { out.hour = null; out.days = ''; }
  return out;
}
export async function saveSkill(env, s, skillId) {
  const c = cleanSkill(s);
  const twin = await one(env, 'SELECT id FROM skills WHERE lower(name) = lower(?) AND id != ?', c.name, skillId || '');
  if (twin) throw new Oops('You already have a skill with that name.');
  const key = skillId || id();
  if (skillId) await run(env, 'UPDATE skills SET name = ?, about = ?, steps = ?, days = ?, hour = ? WHERE id = ?', c.name, c.about, c.steps, c.days, c.hour, key);
  else await run(env, 'INSERT INTO skills (id, name, about, steps, days, hour, created_at) VALUES (?,?,?,?,?,?,?)', key, c.name, c.about, c.steps, c.days, c.hour, stamp());
  return one(env, 'SELECT * FROM skills WHERE id = ?', key);
}

/** Runs a skill and puts the result under "Prepared for you". */
export async function runSkill(env, s) {
  const r = await work(env, { background: true, message: `Do this job now. It is my skill "${s.name}":\n\n${s.steps}` });
  await run(env, 'INSERT INTO prepared (id, skill_id, title, text, created_at) VALUES (?,?,?,?,?)', r.id, s.id, s.name, r.text, stamp());
  return r.id;
}

/** Every hour. A skill runs once on its day, at its hour or up to 3 hours later if that failed. Two at most each time. */
export async function runDue(env) {
  const p = await profileOf(env);
  if (!p.name) return 0;
  const now = localNow(p.timezone), hour = Math.floor(now.min / 60);
  const due = (await all(env, 'SELECT * FROM skills WHERE hour IS NOT NULL AND hour <= ? AND hour >= ? AND (last_run IS NULL OR last_run < ?)', hour, hour - 3, now.day)).filter((s) => s.days.includes(String(dow(now.day)))).slice(0, 2);
  for (const s of due) {
    try { await runSkill(env, s); await run(env, 'UPDATE skills SET last_run = ? WHERE id = ?', now.day, s.id); await run(env, "DELETE FROM settings WHERE key = 'last_problem'"); } catch (e) {
      console.error('skill', s.name, e.message);
      await put(env, 'last_problem', `${s.name} did not run: ${e.status ? e.message : 'something went wrong.'}`).run();
    }
  }
  await env.DB.batch([env.DB.prepare("DELETE FROM prepared WHERE state = 'done' AND created_at < ?").bind(addDays(now.day, -30)), env.DB.prepare('DELETE FROM events WHERE day < ?').bind(addDays(now.day, -30))]);
  return due.length;
}
