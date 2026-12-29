// v.0.4.0 2026-12-29 | Calendar: READS your meetings through the private link of your calendar. It cannot change anything there.
// The server only passes the calendar file on; the app on your device reads it (public/ics.js) and sends back the next weeks.
import { all, get, Oops, put } from '../db.js';
import { lock, unlock } from '../auth.js';
import { hhmm } from '../clock.js';

const MAX_LINKS = 4;
const links = async (env) => JSON.parse((await unlock(env, 'calendar_links')) || '[]');

export const calendar = {
  id: 'calendar', name: 'Calendar by link', about: 'Only if you do not use Connections: reads your meetings through a private calendar link.',
  prompt: 'The owner\'s calendar is connected, read only. Use see_calendar for meetings. You cannot create, move or cancel meetings: propose a task or a draft instead.',
  tools: [{ name: 'see_calendar', outside: true, description: 'Read the owner\'s meetings between two days.',
    input_schema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } }, required: ['from', 'to'] },
    async run(c, a) {
      const r = await all(c.env, 'SELECT * FROM events WHERE day >= ? AND day <= ? ORDER BY day, start_min LIMIT 100', String(a.from), String(a.to));
      return r.length ? r.map((e) => `${e.day} ${e.all_day ? 'all day' : `${hhmm(e.start_min)}-${hhmm(e.end_min)}`} ${e.title}${e.place ? ` (${e.place})` : ''}`).join('\n') : 'No meetings in these days.';
    } }],
  routes: {
    'GET /calendar': async (env) => ({ links: (await links(env)).map((l) => ({ name: l.name, host: new URL(l.url).host })), read_at: await get(env, 'calendar_read_at') }),
    'POST /calendar/links': async (env, req, body) => {
      const list = await links(env), url = String(body.url || '').trim().replace(/^webcals?:/i, 'https:');
      if (!URL.canParse(url) || new URL(url).protocol !== 'https:') throw new Oops('That is not a calendar link. It must start with https:// or webcal://.');
      if (list.length >= MAX_LINKS) throw new Oops(`You can connect up to ${MAX_LINKS} calendars.`);
      if (list.some((l) => l.url === url)) throw new Oops('That calendar is already connected.');
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (!r?.ok) throw new Oops('That link did not open. Copy it again from your calendar. Some companies block sharing by link.');
      const reader = r.body.getReader(), first = new TextDecoder().decode((await reader.read()).value || new Uint8Array());
      reader.cancel().catch(() => {});
      if (!first.includes('BEGIN:VCALENDAR')) throw new Oops('That link opens a web page, not a calendar. Look for the "secret address in iCal format" (Google) or the "ICS" link (Outlook).');
      list.push({ name: String(body.name || 'Calendar').slice(0, 40), url });
      await put(env, 'calendar_links', await lock(env, JSON.stringify(list))).run();
      return { ok: true };
    },
    'DELETE /calendar/links/:id': async (env, req, body, i) => {
      const list = await links(env); list.splice(Number(i), 1);
      await env.DB.batch([put(env, 'calendar_links', await lock(env, JSON.stringify(list))), env.DB.prepare('DELETE FROM events WHERE source IS NULL')]);
      return { ok: true };
    },
    'GET /calendar/file/:id': async (env, req, body, i) => {
      const l = (await links(env))[Number(i)];
      if (!l) throw new Oops('That calendar is not connected.', 404);
      const r = await fetch(l.url, { signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (!r?.ok) throw new Oops(`The calendar "${l.name}" did not open.`, 502);
      return new Response(r.body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    },
    'PUT /calendar/events': async (env, req, body) => {
      const int = (v) => Math.min(1440, Math.max(0, Math.round(Number(v) || 0)));
      const rows = (Array.isArray(body.events) ? body.events : []).filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.day)).slice(0, 600)
        .map((e) => [String(e.title || 'Busy').slice(0, 200), e.day, int(e.start), int(e.end), e.all_day ? 1 : 0, String(e.place || '').slice(0, 200) || null]);
      await env.DB.batch([env.DB.prepare('DELETE FROM events WHERE source IS NULL'),
        env.DB.prepare(`INSERT INTO events (title, day, start_min, end_min, all_day, place) SELECT json_extract(value,'$[0]'), json_extract(value,'$[1]'), json_extract(value,'$[2]'), json_extract(value,'$[3]'), json_extract(value,'$[4]'), json_extract(value,'$[5]') FROM json_each(?)`).bind(JSON.stringify(rows)),
        put(env, 'calendar_read_at', new Date().toISOString())]);
      return { saved: rows.length };
    },
  },
};
