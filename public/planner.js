// v.0.1.0 2026-12-29 | Plans the day. Plain rules, no AI: the same input always gives the same plan. Used by the server and the app.
const DAY = 86400000;
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** 1 = Monday ... 7 = Sunday */
export const dow = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const toMin = (t) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

export const GAP = 10;        // minutes between two things
export const BLOCK = 90;      // longest stretch on one task
const SMALLEST = 15;
const RANK = { High: 0, Medium: 1, Low: 2 };

/** Late first, then by deadline and priority. A high priority counts as if it were due two days earlier. */
export function order(tasks, today) {
  const score = (t) => (t.due ? Math.max(-3, (Date.parse(t.due) - Date.parse(today)) / DAY) : 14) + (RANK[t.priority] ?? 1) * 2;
  return [...tasks].sort((a, b) => score(a) - score(b) || (a.created_at || '').localeCompare(b.created_at || '') || String(a.id).localeCompare(String(b.id)));
}

/**
 * tasks:   [{id, title, minutes, priority, due, start, area}]. A task with a day AND a start time is fixed.
 * events:  [{title, day, start, end, all_day}] from the calendar plugin.
 * hours:   {days: [1..7], start, end, lunch_start, lunch_end} in minutes.
 * returns  {days: [{day, items, free}], noRoom: [{id, title, missing, due}], clashes: [[a, b]]}
 */
export function planDays({ tasks, events = [], hours, now, days = 7 }) {
  const open = tasks.filter((t) => t.status !== 'done');
  const fixed = open.filter((t) => t.due && t.start != null);
  const loose = order(open.filter((t) => !(t.due && t.start != null)), now.day);
  const out = [], clashes = [];

  for (let i = 0; i < days; i++) {
    const day = addDays(now.day, i), items = [];
    for (const e of events) if (e.day === day && !e.all_day) items.push({ kind: 'event', title: e.title, start: e.start, end: Math.max(e.end, e.start + 5) });
    for (const t of fixed) if (t.due === day) items.push({ kind: 'fixed', id: t.id, title: t.title, area: t.area, start: t.start, end: Math.min(1440, t.start + (t.minutes || 30)) });
    items.sort((a, b) => a.start - b.start);
    for (let k = 1; k < items.length; k++) if (items[k].start < items[k - 1].end) clashes.push({ day, a: items[k - 1].title, b: items[k].title });
    if (hours.lunch_end > hours.lunch_start && hours.days.includes(dow(day))) items.push({ kind: 'lunch', title: 'Lunch', start: hours.lunch_start, end: hours.lunch_end });
    out.push({ day, items, work: hours.days.includes(dow(day)) });
  }

  const gapsOf = (d) => {
    if (!d.work) return [];
    let from = hours.start;
    if (d.day === now.day) from = Math.max(from, Math.ceil((now.min + 1) / 15) * 15);
    const gaps = [];
    for (const b of [...d.items].sort((a, c) => a.start - c.start)) {
      const pad = b.kind === 'lunch' ? 0 : GAP;
      if (b.start - pad > from) gaps.push([from, Math.min(b.start - pad, hours.end)]);
      from = Math.max(from, b.end + pad);
    }
    if (from < hours.end) gaps.push([from, hours.end]);
    return gaps.filter(([a, b]) => b - a >= SMALLEST);
  };

  const noRoom = [];
  for (const t of loose) {
    const total = t.minutes || 30, parts = [];
    let left = total;
    for (const d of out) {
      while (left > 0) {
        const want = Math.min(left, BLOCK), gaps = gapsOf(d);
        // Whole block first; a long task may also start in a smaller gap of at least 30 minutes.
        const g = gaps.find(([a, b]) => b - a >= want) || (left > 30 ? gaps.find(([a, b]) => b - a >= 30) : null);
        if (!g) break;
        const len = Math.min(want, g[1] - g[0]);
        const item = { kind: 'task', id: t.id, title: t.title, area: t.area, start: g[0], end: g[0] + len, late: !!t.due && d.day > t.due };
        d.items.push(item); parts.push(item); left -= len;
      }
      if (left <= 0) break;
    }
    if (parts.length > 1) parts.forEach((p, i) => { p.part = i + 1; p.parts = parts.length; });
    if (left > 0) noRoom.push({ id: t.id, title: t.title, missing: left, due: t.due || null });
  }
  for (const d of out) { d.items.sort((a, b) => a.start - b.start || a.end - b.end); d.free = gapsOf(d).reduce((n, [a, b]) => n + b - a, 0); }
  return { days: out, noRoom, clashes };
}
