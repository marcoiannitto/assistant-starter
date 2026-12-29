// v.0.1.0 2026-12-29 | Reads a calendar file (iCal) on your own device: Google, Outlook and Apple. Repeating meetings, changed and cancelled dates, time zones.
import { addDays, dow } from './planner.js';

// Outlook writes its own names for time zones
const WINDOWS = { 'Singapore Standard Time': 'Asia/Singapore', 'China Standard Time': 'Asia/Shanghai', 'Taipei Standard Time': 'Asia/Taipei', 'SE Asia Standard Time': 'Asia/Bangkok', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul', 'India Standard Time': 'Asia/Kolkata', 'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh', 'W. Australia Standard Time': 'Australia/Perth', 'AUS Eastern Standard Time': 'Australia/Sydney', 'E. Australia Standard Time': 'Australia/Brisbane', 'New Zealand Standard Time': 'Pacific/Auckland', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw', 'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Bucharest', 'Turkey Standard Time': 'Europe/Istanbul', 'Russian Standard Time': 'Europe/Moscow', 'South Africa Standard Time': 'Africa/Johannesburg', 'Egypt Standard Time': 'Africa/Cairo', 'E. Africa Standard Time': 'Africa/Nairobi', 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles', 'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Buenos_Aires', 'Hawaiian Standard Time': 'Pacific/Honolulu', UTC: 'UTC' };
const formats = {};
const fmt = (tz) => (formats[tz] ??= new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
const zone = (tz, own) => { const z = WINDOWS[tz] || tz; try { fmt(z); return z; } catch { return own; } };
/** A moment (ms) as a wall clock in a zone, written as if it were UTC. */
const wall = (ms, tz) => { const p = Object.fromEntries(fmt(tz).formatToParts(ms).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); };
const moment = (w, tz) => { let t = w - (wall(w, tz) - w); t = w - (wall(t, tz) - t); return t; };
const iso = (w) => new Date(w).toISOString().slice(0, 10);

function when(line, own) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d*(Z?))?$/.exec(line.value.trim());
  if (!m) return null;
  const w = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  if (!m[4]) return { w, all: true, tz: own };
  return { w, all: false, tz: m[6] ? 'UTC' : zone(line.params.TZID?.replace(/"/g, ''), own) };
}
function parseLine(s) {
  let q = false, i = 0;
  for (; i < s.length; i++) { if (s[i] === '"') q = !q; else if (s[i] === ':' && !q) break; }
  const [name, ...ps] = s.slice(0, i).split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  return { name: name.toUpperCase(), params: Object.fromEntries(ps.map((p) => { const k = p.indexOf('='); return [p.slice(0, k).toUpperCase(), p.slice(k + 1)]; })), value: s.slice(i + 1) };
}
const clean = (s) => (s || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
const length = (s) => { const m = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(s) || []; return ((+m[1] || 0) * 10080 + (+m[2] || 0) * 1440 + (+m[3] || 0) * 60 + (+m[4] || 0)) * 60000; };

/** All start moments (wall clock) of a repeating meeting, up to `stop`. */
function* repeat(rule, first, stop, tz, all) {
  const r = Object.fromEntries(rule.split(';').map((x) => x.split('='))), every = Math.max(1, +r.INTERVAL || 1), count = +r.COUNT || Infinity;
  const u = r.UNTIL && when({ value: r.UNTIL, params: {} }, tz); // a day counts in full, a time counts to the minute
  const over = (w) => u && (u.all ? w >= u.w + 86400000 : (all ? w : moment(w, tz)) > moment(u.w, u.tz === 'UTC' ? 'UTC' : tz));
  const names = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'], by = (r.BYDAY || '').split(',').filter(Boolean).map((x) => ({ n: parseInt(x, 10) || 0, d: names.indexOf(x.slice(-2)) + 1 }));
  const day0 = iso(first), time = first - Date.parse(day0 + 'T00:00:00Z'), at = (day) => Date.parse(day + 'T00:00:00Z') + time;
  let n = 0;
  for (let k = 0; k < 20000; k++) {
    let days = [];
    if (r.FREQ === 'DAILY') { days = [addDays(day0, k * every)]; if (by.length) days = days.filter((d) => by.some((b) => b.d === dow(d))); if (at(addDays(day0, k * every)) > stop) return; }
    else if (r.FREQ === 'WEEKLY') { const start = r.WKST === 'SU' ? addDays(day0, -(dow(day0) % 7)) : addDays(day0, 1 - dow(day0)), monday = addDays(start, k * every * 7); if (at(monday) > stop) return;
      days = by.length ? Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => by.some((b) => b.d === dow(d))) : [addDays(day0, k * every * 7)]; }
    else if (r.FREQ === 'MONTHLY' || r.FREQ === 'YEARLY') {
      const step = r.FREQ === 'YEARLY' ? 12 * every : every, f = new Date(day0), base = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + k * step, 1));
      if (r.FREQ === 'YEARLY' && r.BYMONTH) base.setUTCMonth(+r.BYMONTH.split(',')[0] - 1);
      if (+base > stop) return;
      const y = base.getUTCFullYear(), mo = base.getUTCMonth(), last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), month = Array.from({ length: last }, (_, i) => iso(Date.UTC(y, mo, i + 1)));
      if (by.length) { const pos = (r.BYSETPOS || '').split(',').filter(Boolean).map(Number);
        const hits = [...new Set(by.flatMap((b) => { const same = month.filter((d) => dow(d) === b.d); return b.n > 0 ? [same[b.n - 1]] : b.n < 0 ? [same[same.length + b.n]] : same; }).filter(Boolean))].sort();
        days = pos.length ? pos.map((p) => hits[p > 0 ? p - 1 : hits.length + p]).filter(Boolean).sort() : hits;
      } else days = (r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : [f.getUTCDate()]).map((d) => month[d > 0 ? d - 1 : last + d]).filter(Boolean).sort();
    } else return;
    for (const d of days) { const w = at(d); if (w < first) continue; if (w > stop || over(w) || ++n > count) return; yield w; }
  }
}

/** Meetings between two days, in the owner's own time zone: [{title, day, start, end, all_day, place}] */
export function readCalendar(text, { from, to, tz }) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), found = [];
  let e = null, depth = 0;
  for (const s of lines) {
    if (s === 'BEGIN:VEVENT') { e = { ex: [] }; depth = 0; continue; }
    if (!e) continue;
    if (s.startsWith('BEGIN:')) { depth++; continue; }
    if (s.startsWith('END:') && s !== 'END:VEVENT') { depth--; continue; }
    if (s === 'END:VEVENT') { if (e.start) found.push(e); e = null; continue; }
    if (depth) continue;
    const l = parseLine(s);
    if (l.name === 'DTSTART') e.start = when(l, tz);
    else if (l.name === 'DTEND') e.end = when(l, tz);
    else if (l.name === 'DURATION') e.length = length(l.value);
    else if (l.name === 'EXDATE') for (const v of l.value.split(',')) { const x = when({ ...l, value: v }, tz); if (x) e.ex.push(x.all ? x.w : moment(x.w, x.tz)); }
    else if (l.name === 'RECURRENCE-ID') { const x = when(l, tz); if (x) e.instead = x.all ? x.w : moment(x.w, x.tz); }
    else if (['SUMMARY', 'UID', 'RRULE', 'STATUS', 'LOCATION', 'TRANSP', 'X-MICROSOFT-CDO-BUSYSTATUS'].includes(l.name)) e[l.name] = l.value;
  }
  const changed = new Map();
  for (const x of found) if (x.instead != null) changed.set(x.UID, [...(changed.get(x.UID) || []), x.instead]);
  const stop = Date.parse(addDays(to, 2) + 'T00:00:00Z'), out = [];
  for (const x of found) {
    if (x.STATUS === 'CANCELLED' || x.TRANSP === 'TRANSPARENT' || x['X-MICROSOFT-CDO-BUSYSTATUS'] === 'FREE') { if (!x.start.all) continue; if (x.STATUS === 'CANCELLED') continue; }
    const { all, tz: z } = x.start, real = (w) => (all ? w : moment(w, z)), dur = x.length ?? (x.end ? (all ? x.end.w - x.start.w : moment(x.end.w, x.end.tz) - real(x.start.w)) : all ? 86400000 : 0);
    const starts = x.RRULE && x.instead == null ? repeat(x.RRULE, x.start.w, stop, z, all) : [x.start.w];
    for (const w of starts) {
      if (w < Date.parse(from + 'T00:00:00Z') - dur - 2 * 86400000) continue;
      const s = real(w);
      if (x.instead == null && (x.ex.includes(s) || changed.get(x.UID)?.includes(s))) continue;
      const base = { title: clean(x.SUMMARY) || 'Busy', place: clean(x.LOCATION) };
      if (all) { for (let d = iso(w), i = 0; i < Math.max(1, Math.round(dur / 86400000)) && i < 60; i++, d = addDays(d, 1)) if (d >= from && d <= to) out.push({ ...base, day: d, start: 0, end: 1440, all_day: true }); continue; }
      const a = wall(s, tz), b = wall(s + dur, tz);
      for (let d = iso(a), i = 0; i < 15; i++, d = addDays(d, 1)) { // a meeting past midnight is shown on both days
        const t = Date.parse(d + 'T00:00:00Z'); if (i && t >= b) break;
        if (d >= from && d <= to) out.push({ ...base, day: d, start: Math.max(0, (a - t) / 60000), end: Math.min(1440, (b - t) / 60000), all_day: false });
      }
    }
  }
  return out.sort((p, q) => p.day.localeCompare(q.day) || p.start - q.start);
}
