// v.0.8.0 2026-12-31 | Connections: email and calendar. The ONLY file that talks to the connection service (Composio).
// This file only READS mail and meetings. Everything that writes is in src/write.js, and only a card that you approve can start it.
import { all, get, id, Oops, put } from './db.js';
import { lock, unlock } from './auth.js';
import { addDays, localNow } from './clock.js';
import { eventTools } from './events.js';

const HUB = 'https://backend.composio.dev/api/v3.1';
export const SERVICES = {
  gmail: { name: 'Gmail', gives: 'mail', note: 'Google asks for full access to your mailbox. That is the only kind this login offers. This app reads, and saves a draft when you press the button. It never sends.' },
  googlecalendar: { name: 'Google Calendar', gives: 'calendar', note: 'Your main calendar. This app reads it, and changes it only after your OK on a card.' },
  outlook: { name: 'Outlook', gives: 'mail and calendar', note: 'Microsoft 365 or outlook.com. A work account may need an OK from your IT team. This app reads, and changes something only after your OK on a card. It never sends.' },
};
const HOSTS = { gmail: 'https://gmail.googleapis.com/gmail/v1/users/me/', googlecalendar: 'https://www.googleapis.com/calendar/v3/calendars/primary/', outlook: 'https://graph.microsoft.com/v1.0/me/' };

async function hub(env, method, path, body, key) {
  const k = key || await unlock(env, 'hub_key');
  if (!k) throw new Oops('Connect your email and calendar first, in More, Connections.', 409);
  let r;
  try { r = await fetch((env.HUB_URL || HUB) + path, { method, headers: { 'x-api-key': k, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) }); } catch { throw new Oops('The connection service did not answer. Try again in a minute.', 502); }
  if (r.ok) return r.status === 204 ? {} : r.json();
  const text = (await r.text()).slice(0, 300); console.error('hub', r.status, path.replace(/[A-Za-z0-9_-]{14,}/g, '*'), text.slice(0, 160));
  const e = new Oops(r.status === 401 ? 'The connection service did not accept the key. Copy it again: Settings, API Keys.' : r.status === 402 || r.status === 429 ? 'The free amount of the connection service is used up for now. Try again later.' : `The connection service gave an error (${r.status}).`, 502);
  e.code = r.status; throw e;
}

const newSession = async (env, key) => {
  const owner = (await get(env, 'hub_owner')) || `owner-${id()}`;
  const s = await hub(env, 'POST', '/tool_router/session', { user_id: owner, toolkits: { enable: Object.keys(SERVICES) } }, key), sid = s.session_id || s.id;
  if (!sid) throw new Oops('The connection service sent an answer the app could not read.', 502);
  await env.DB.batch([put(env, 'hub_owner', owner), put(env, 'hub_session', sid)]);
  return sid;
};
/** Calls something inside our session. When the session is gone, it makes a new one and tries once more. */
async function inSession(env, method, path, body) {
  const sid = (await get(env, 'hub_session')) || await newSession(env);
  try { return await hub(env, method, `/tool_router/session/${sid}${path}`, body); } catch (e) {
    if (e.code !== 404 && e.code !== 410) throw e;
    return hub(env, method, `/tool_router/session/${await newSession(env)}${path}`, body);
  }
}

export async function saveKey(env, key) {
  const k = String(key || '').trim();
  if (k.length < 10) throw new Oops('Paste the whole key.');
  await newSession(env, k); // proves that the key works before it is stored
  await put(env, 'hub_key', await lock(env, k)).run();
}
/** Which services are logged in. Asked at the service, and remembered so that a normal message needs no extra call. */
export async function status(env) {
  const r = await inSession(env, 'GET', '/toolkits?limit=50'), now = {};
  for (const t of r.items || []) if (SERVICES[t.slug] && t.connected_account?.status === 'ACTIVE') now[t.slug] = t.connected_account.id || true;
  await put(env, 'connected', now).run();
  return now;
}
export const connected = async (env) => (await get(env, 'connected', true)) || {};

/** The link to the login page of Google or Microsoft. */
export async function loginLink(env, service, back) {
  if (!Object.hasOwn(SERVICES, service)) throw new Oops('That service is not available.', 404);
  const r = await inSession(env, 'POST', '/link', { toolkit: service, callback_url: back }), u = r.redirect_url || '';
  if (!URL.canParse(u) || new URL(u).protocol !== 'https:' || !/(^|\.)composio\.dev$/.test(new URL(u).hostname)) throw new Oops('The connection service sent a strange login page, so the app did not open it.', 502);
  return u;
}
export async function disconnect(env, service) {
  const c = await connected(env), account = c[service];
  if (typeof account === 'string') { await hub(env, 'POST', `/connected_accounts/${encodeURIComponent(account)}/revoke`).catch(() => {}); await hub(env, 'DELETE', `/connected_accounts/${encodeURIComponent(account)}`).catch((e) => { if (e.code !== 404) throw e; }); }
  delete c[service];
  await env.DB.batch([put(env, 'connected', c), env.DB.prepare('DELETE FROM events WHERE source = ?').bind(service)]);
}
export async function forgetHub(env) {
  for (const s of Object.keys(await connected(env))) await disconnect(env, s);
  await env.DB.batch([env.DB.prepare("DELETE FROM settings WHERE key IN ('hub_key', 'hub_session', 'connected', 'mail_seen', 'synced_at')"), env.DB.prepare('DELETE FROM events WHERE source IS NOT NULL')]);
}

/** One request to Google or Microsoft, through the connection service. Used by `read` here and by src/write.js, by nothing else. */
export async function proxy(env, service, method, path, { headers = [], body } = {}) {
  const full = HOSTS[service] + path, ask = (endpoint) => inSession(env, 'POST', '/proxy_execute', { toolkit_slug: service, endpoint, method, ...(body ? { body } : {}), ...(headers.length ? { parameters: headers.map(([name, value]) => ({ name, value, type: 'header' })) } : {}) });
  try { return await ask(full); } catch (e) { if (e.code !== 400) throw e; const u = new URL(full); return ask(u.pathname + u.search); }
}
/** Reads one address of Google or Microsoft. Always GET. */
async function read(env, service, path, headers = []) {
  const r = await proxy(env, service, 'GET', path, { headers });
  if (r.result_type === 'blocked') throw new Oops(`The connection service blocked reading ${SERVICES[service].name}.`, 502);
  if (r.status === 401 || r.status === 403) throw new Oops(`${SERVICES[service].name} needs a new login. Open More, Connections and connect it again.`, 502);
  if (r.status >= 400) throw new Oops(`${SERVICES[service].name} gave an error (${r.status}).`, 502);
  return typeof r.data === 'string' ? JSON.parse(r.data) : r.data || {};
}

// ---------- mail ----------
const person = (s) => String(s || '').replace(/"/g, '').slice(0, 100), short = (s, n) => String(s || '').replace(/[\u200b-\u200f\u034f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const query = (o) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

/** Newest mails: [{id, from, subject, at, start}]. Without a search: the inbox of the last days, without advertising. */
export async function mails(env, { search = '', days = 2, max = 12, unread = false } = {}) {
  const c = await connected(env), out = [], word = String(search).replace(/["\\]/g, ' ').trim().slice(0, 80);
  if (c.gmail) {
    const q = word || `in:inbox ${unread ? 'is:unread' : `newer_than:${days}d`} -from:me -category:promotions -category:social -category:forums`;
    const list = (await read(env, 'gmail', `messages?${query({ q, maxResults: max })}`)).messages || [];
    const one = (m) => read(env, 'gmail', `messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=${encodeURIComponent('id,internalDate,snippet,payload/headers')}`);
    for (const m of await Promise.all(list.slice(0, max).map(one))) {
      const head = (n) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value;
      out.push({ id: `gmail:${m.id}`, from: person(head('from')), subject: short(head('subject'), 160), at: new Date(Number(m.internalDate)).toISOString(), start: short(m.snippet, 240) });
    }
  }
  if (c.outlook) {
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 19) + 'Z', fields = 'id,subject,from,receivedDateTime,bodyPreview,inferenceClassification';
    const r = await read(env, 'outlook', word ? `messages?${query({ $search: `"${word}"`, $top: max, $select: fields })}` : `mailFolders/inbox/messages?${query({ $filter: unread ? 'receivedDateTime ge 2000-01-01T00:00:00Z and isRead eq false' : `receivedDateTime ge ${since}`, $orderby: 'receivedDateTime desc', $top: max, $select: fields })}`);
    for (const m of r.value || []) out.push({ id: `outlook:${m.id}`, from: person(`${m.from?.emailAddress?.name || ''} <${m.from?.emailAddress?.address || ''}>`), subject: short(m.subject, 160), at: m.receivedDateTime, start: short(m.bodyPreview, 240) });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
const address = (s) => (/<([^<>\s]+@[^<>\s]+)>/.exec(s) || /([^\s<>,;"]+@[^\s<>,;"]+)/.exec(s) || [])[1]?.toLowerCase() || '', nameOf = (s) => person(String(s).split(',')[0].replace(/<.*/, '')).trim();
const MACHINE = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|notifications?|calendar-notification)\b/i, REPLY_TO_INVITE = /^(accepted|declined|tentative|tentatively accepted|automatic reply|out of office)\s*:/i;
/** The newest unread mails, whatever their age: [{id, who, name, subject, at, start}]. Reading them here does not mark them as read. */
export const unreadMails = async (env, max) => (await mails(env, { unread: true, max })).slice(0, max).map(({ from, ...m }) => ({ ...m, who: address(from), name: nameOf(from) || address(from) }));
export const isMachine = (who) => MACHINE.test(who);
/**
 * Conversations where the last word is mine and nobody answered for `wait` days: [{id, who, name, subject, at, start}].
 * Decided here from the mailbox itself, not by the AI. At most 10 for each mailbox, newest first.
 */
export async function unanswered(env, { wait = 3 } = {}) {
  const c = await connected(env), out = [], until = Date.now() - wait * 86400000, back = Math.max(14, wait + 11), MAX = 10;
  const add = (x) => { if (x.who && !MACHINE.test(x.who) && !REPLY_TO_INVITE.test(x.subject)) out.push(x); };
  if (c.gmail) {
    const list = (await read(env, 'gmail', `threads?${query({ q: `in:sent older_than:${wait}d newer_than:${back}d`, maxResults: MAX })}`)).threads || [];
    const all = await Promise.all(list.slice(0, MAX).map((t) => read(env, 'gmail', `threads/${encodeURIComponent(t.id)}?format=metadata&metadataHeaders=To&metadataHeaders=From&metadataHeaders=Subject&fields=${encodeURIComponent('messages(id,internalDate,labelIds,snippet,payload/headers)')}`)));
    for (const t of all) {
      const real = (t.messages || []).filter((m) => !m.labelIds?.some((l) => ['DRAFT', 'TRASH'].includes(l))).sort((a, b) => a.internalDate - b.internalDate), m = real.at(-1);
      if (!m || !m.labelIds?.includes('SENT') || Number(m.internalDate) > until) continue; // they answered, or it is too early
      const head = (n) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value || '', who = address(head('to'));
      if (who !== address(head('from'))) add({ id: `gmail:${m.id}`, who, name: nameOf(head('to')) || who, subject: short(head('subject'), 160), at: new Date(Number(m.internalDate)).toISOString(), start: short(m.snippet, 240) });
    }
  }
  if (c.outlook) {
    const day = (t) => new Date(t).toISOString().slice(0, 19) + 'Z', seen = new Set();
    const sent = (await read(env, 'outlook', `mailFolders/sentitems/messages?${query({ $filter: `sentDateTime ge ${day(Date.now() - back * 86400000)} and sentDateTime le ${day(until)}`, $orderby: 'sentDateTime desc', $top: 25, $select: 'id,conversationId,subject,from,toRecipients,sentDateTime,bodyPreview' })}`)).value || [];
    const mine = sent.filter((m) => m.conversationId && !seen.has(m.conversationId) && seen.add(m.conversationId)).slice(0, MAX);
    const later = await Promise.all(mine.map((m) => read(env, 'outlook', `messages?${query({ $filter: `conversationId eq '${m.conversationId.replace(/'/g, "''")}'`, $top: 30, $select: 'id,sentDateTime,isDraft' })}`)));
    mine.forEach((m, i) => {
      if ((later[i].value || []).some((x) => !x.isDraft && x.id !== m.id && x.sentDateTime > m.sentDateTime)) return;
      const to = m.toRecipients?.[0]?.emailAddress || {}, who = String(to.address || '').toLowerCase();
      if (who !== String(m.from?.emailAddress?.address || '').toLowerCase()) add({ id: `outlook:${m.id}`, who, name: person(to.name) || who, subject: short(m.subject, 160), at: m.sentDateTime, start: short(m.bodyPreview, 240) });
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
const decode = (s) => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.slice(0, 16000).replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0))); } catch { return ''; } };
const plainPart = (p) => (p?.mimeType === 'text/plain' && p.body?.data ? p.body.data : (p?.parts || []).map(plainPart).find(Boolean) || null);

export async function readMail(env, ref) {
  const [service, mail] = [String(ref).split(':')[0], String(ref).split(':').slice(1).join(':')], c = await connected(env);
  if (!mail || !['gmail', 'outlook'].includes(service) || !c[service] || !/^[\w=+/-]{5,400}$/.test(mail)) throw new Oops('Use an id from check_mail.');
  if (service === 'gmail') { const m = await read(env, 'gmail', `messages/${encodeURIComponent(mail)}?format=full`), t = plainPart(m.payload); return (t ? decode(t) : m.snippet || '').slice(0, 6000); }
  const m = await read(env, 'outlook', `messages/${encodeURIComponent(mail)}?$select=body`, [['Prefer', 'outlook.body-content-type="text"']]);
  return String(m.body?.content || '').slice(0, 6000);
}
export const mailLine = (m) => `[${m.id}] ${m.at.slice(0, 16).replace('T', ' ')} | ${m.from} | ${m.subject} | ${m.start}`;

// ---------- calendar ----------
const min = (t) => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16));
/** One meeting as rows, one for each day it touches. */
function rows(e, source, from, to) {
  const out = [];
  for (let d = e.day, i = 0; i < 15 && d <= e.last; d = addDays(d, 1), i++) {
    const start = e.all ? 0 : d === e.day ? e.start : 0, end = e.all ? 1440 : d === e.last ? e.end : 1440;
    if (d >= from && d <= to && end > start) out.push([short(e.title, 200) || 'Busy', d, start, end, e.all ? 1 : 0, short(e.place, 200) || null, source, e.ref || null, e.shared ? 1 : 0]);
  }
  return out;
}
/** Brings the meetings of the next two weeks into the app. */
export async function syncCalendar(env, tz) {
  const c = await connected(env), today = localNow(tz).day, from = addDays(today, -1), to = addDays(today, 14), list = [], done = [];
  if (c.googlecalendar) {
    const r = await read(env, 'googlecalendar', `events?${query({ singleEvents: 'true', orderBy: 'startTime', timeMin: `${from}T00:00:00Z`, timeMax: `${addDays(to, 1)}T00:00:00Z`, timeZone: tz, maxResults: 250, fields: 'items(id,summary,location,start,end,status,transparency,attendees(self,responseStatus))' })}`);
    for (const e of r.items || []) {
      if (e.status === 'cancelled' || e.transparency === 'transparent' || e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue;
      const more = { ref: e.id, shared: e.attendees?.some((a) => !a.self) };
      if (e.start?.date) list.push(...rows({ ...more, title: e.summary, place: e.location, all: true, day: e.start.date, last: addDays(e.end.date, -1) }, 'googlecalendar', from, to));
      else if (e.start?.dateTime) list.push(...rows({ ...more, title: e.summary, place: e.location, day: e.start.dateTime.slice(0, 10), start: min(e.start.dateTime), last: e.end.dateTime.slice(0, 10), end: min(e.end.dateTime) }, 'googlecalendar', from, to));
    }
    done.push('googlecalendar');
  }
  if (c.outlook) {
    const r = await read(env, 'outlook', `calendarView?${query({ startDateTime: `${from}T00:00:00Z`, endDateTime: `${addDays(to, 1)}T00:00:00Z`, $top: 200, $orderby: 'start/dateTime', $select: 'id,subject,attendees,isOrganizer,start,end,isAllDay,isCancelled,showAs,location,responseStatus' })}`, [['Prefer', 'outlook.timezone="UTC"']]);
    for (const e of r.value || []) {
      if (e.isCancelled || e.showAs === 'free' || e.responseStatus?.response === 'declined') continue;
      const ref = e.id, shared = e.attendees?.length > 0 || e.isOrganizer === false, title = e.subject, place = e.location?.displayName;
      if (e.isAllDay) { list.push(...rows({ ref, shared, title, place, all: true, day: e.start.dateTime.slice(0, 10), last: addDays(e.end.dateTime.slice(0, 10), -1) }, 'outlook', from, to)); continue; }
      const a = localNow(tz, new Date(e.start.dateTime.slice(0, 19) + 'Z')), b = localNow(tz, new Date(e.end.dateTime.slice(0, 19) + 'Z'));
      list.push(...rows({ ref, shared, title, place, day: a.day, start: a.min, last: b.day, end: b.min }, 'outlook', from, to));
    }
    done.push('outlook');
  }
  if (!done.length) return false;
  await env.DB.batch([env.DB.prepare(`DELETE FROM events WHERE source IN (${done.map(() => '?').join(',')})`).bind(...done),
    env.DB.prepare(`INSERT INTO events (title, day, start_min, end_min, all_day, place, source, ref, shared) SELECT ${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => `json_extract(value,'$[${n}]')`).join(', ')} FROM json_each(?)`).bind(JSON.stringify(list.slice(0, 600))),
    put(env, 'synced_at', new Date().toISOString())]);
  return true;
}

// ---------- the mails of the morning ----------
/** New mails since the last morning, as text for the AI. `keep` remembers them, so tomorrow they are not suggested again. */
export async function morningMail(env) {
  const c = await connected(env);
  if (!c.gmail && !c.outlook) return null;
  const seen = (await get(env, 'mail_seen', true)) || [], list = (await mails(env, { days: 3 })).filter((m) => !seen.includes(m.id));
  return { text: list.map(mailLine).join('\n'), n: list.length, keep: () => put(env, 'mail_seen', [...list.map((m) => m.id), ...seen].slice(0, 200)).run() };
}

/** What the assistant can do with the connections. Empty when nothing is connected. */
export async function connectionTools(env) {
  const c = await connected(env), mail = c.gmail || c.outlook, cal = c.googlecalendar || c.outlook, str = (description) => ({ type: 'string', description });
  const tools = [], prompt = [];
  if (mail) {
    prompt.push('The owner\'s mailbox is connected. Use check_mail for questions about mails and read_mail for the full text of one. You cannot send, answer, move or delete mails: write a draft instead.');
    tools.push({ name: 'check_mail', outside: true, description: 'Look at the mailbox. Without a search: the newest mails of the last days.', input_schema: { type: 'object', properties: { search: str('A name or a word') } },
      async run(x, a) { const l = await mails(x.env, { search: a.search || '', days: 3 }); return l.length ? l.map(mailLine).join('\n') : 'No mails found.'; } },
    { name: 'read_mail', outside: true, description: 'Read the full text of one mail.', input_schema: { type: 'object', properties: { id: str('The id between [ ] from check_mail') }, required: ['id'] },
      async run(x, a) { x.mailsRead = (x.mailsRead || 0) + 1; if (x.mailsRead > 4) throw new Oops('You read enough mails for one time. Work with what you have.'); return await readMail(x.env, String(a.id || '').replace(/[[\]]/g, '')) || 'This mail has no text.'; } });
  }
  else prompt.push('No mailbox is connected. When the owner asks about their mails, do not ask them to paste anything. Say that you cannot see the mailbox yet, and that they can connect it in More, Connections.');
  if (cal) {
    prompt.push('The owner\'s calendar is connected. Something at a fixed time (a meeting, a lunch, an appointment): propose it with add_event, not with add_tasks. To move one, look it up with find_events and use move_event. These are proposals, the owner decides. You cannot invite people or delete events: say so when asked.');
    tools.push(...eventTools);
  } else prompt.push('No calendar is connected. When the owner wants something in the calendar, say that they can connect it in More, Connections, and offer a task with a day and a time.');
  return prompt.length ? [{ prompt: prompt.join('\n- '), tools }] : [];
}

const ago = (t) => (t ? Date.now() - Date.parse(t) : Infinity);
export const routes = {
  'GET /connect': async (env) => {
    const hasKey = !!(await unlock(env, 'hub_key')), now = hasKey ? await status(env).catch(() => null) : {};
    return { hasKey, trouble: now === null, services: Object.entries(SERVICES).map(([i, s]) => ({ id: i, name: s.name, gives: s.gives, note: s.note, on: !!(now || {})[i] })) };
  },
  'PUT /connect/key': async (env, req, b) => { await saveKey(env, b.key); return { ok: true }; },
  'DELETE /connect/key': async (env) => { await forgetHub(env); return { ok: true }; },
  'POST /connect/login': async (env, req, b) => ({ url: await loginLink(env, b.service, `${new URL(req.url).origin}/?back=connect`) }),
  'DELETE /connect/service/:id': async (env, req, b, i) => { if (!Object.hasOwn(SERVICES, i)) throw new Oops('That service is not available.', 404); await disconnect(env, i); return { ok: true }; },
  'POST /connect/sync': async (env, req, b) => {
    if (!b.force && ago(await get(env, 'synced_at')) < 15 * 60000) return { synced: false };
    const p = (await get(env, 'profile', true)) || {};
    return { synced: await syncCalendar(env, p.timezone || 'UTC') };
  },
  /** Reads a little of each connection, so the owner sees that it really works. */
  'GET /connect/check': async (env) => {
    const c = await connected(env), p = (await get(env, 'profile', true)) || {}, out = {};
    if (c.gmail || c.outlook) out.mails = (await mails(env, { days: 7, max: 3 })).map((m) => ({ from: m.from, subject: m.subject }));
    if (c.googlecalendar || c.outlook) { await syncCalendar(env, p.timezone || 'UTC'); out.events = (await all(env, 'SELECT title, day FROM events WHERE source IS NOT NULL AND day >= ? ORDER BY day, start_min LIMIT 3', localNow(p.timezone || 'UTC').day)); }
    return out;
  },
};
