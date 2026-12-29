// v.0.1.0 2026-12-29 | Who the owner is: the answers of the setup interview. Everything personal is here, nothing personal is in the code.
import { get, Oops } from './db.js';
import { validZone } from './clock.js';

export const EMPTY = {
  name: '', role: '', about: '', areas: ['Work', 'Personal'], goals: '', tone: 'Short and friendly', language: 'English', timezone: 'UTC',
  days: [1, 2, 3, 4, 5], start: 540, end: 1080, lunch_start: 720, lunch_end: 780,
  rules: '',            // what it must always or never do
  memory: [],           // facts it learned, each one approved by the owner
  alone: { add_tasks: false, change_tasks: false, remember: false },   // false = ask first
};
export const profileOf = async (env) => ({ ...EMPTY, ...(await get(env, 'profile', true) || {}) });

const text = (v, max) => String(v ?? '').trim().slice(0, max);
export function cleanProfile(p, old = EMPTY) {
  const x = { ...old, ...p }, minutes = (v, name) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1440) throw new Oops(`${name} is not a valid time.`); return n; };
  const out = {
    name: text(x.name, 60), role: text(x.role, 200), about: text(x.about, 1500), goals: text(x.goals, 1000), tone: text(x.tone, 200), language: text(x.language, 40) || 'English',
    areas: [...new Set((Array.isArray(x.areas) ? x.areas : []).map((a) => text(a, 30)).filter(Boolean))].slice(0, 8),
    timezone: validZone(x.timezone) ? x.timezone : 'UTC',
    days: [...new Set((x.days || []).map(Number))].filter((d) => d >= 1 && d <= 7).sort(),
    start: minutes(x.start, 'Start of the day'), end: minutes(x.end, 'End of the day'), lunch_start: minutes(x.lunch_start, 'Lunch'), lunch_end: minutes(x.lunch_end, 'Lunch'),
    rules: text(x.rules, 2000), memory: (Array.isArray(x.memory) ? x.memory : []).map((m) => text(m, 300)).filter(Boolean).slice(-60),
    alone: { add_tasks: !!x.alone?.add_tasks, change_tasks: !!x.alone?.change_tasks, remember: !!x.alone?.remember },
  };
  if (!out.name) throw new Oops('Please fill in your name.');
  if (!out.areas.length) throw new Oops('Keep at least one area, for example Work.');
  if (!out.days.length) throw new Oops('Choose at least one working day.');
  if (out.end - out.start < 60) throw new Oops('Your working day must end at least one hour after it starts.');
  return out;
}
