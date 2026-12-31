// v.0.8.0 2026-12-31 | The ONLY file that writes in your calendar and mailbox. Only src/cards.js may use it, so nothing is written before you press the button on a card.
// It can do five things: put in an event, move one, take out one it made, save a draft, take out a draft it made. There is no code here that sends a mail, invites people or deletes something of yours.
import { Oops } from './db.js';
import { connected, proxy, SERVICES } from './connect.js';

const pad = (n) => String(n).padStart(2, '0'), at = (day, m) => (m >= 1440 ? `${new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)}T00:00:00` : `${day}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:00`);
async function call(env, service, method, path, body, fine = []) {
  const r = await proxy(env, service, method, path, { body });
  if (r.result_type === 'blocked') throw new Oops(`The connection service blocked this change in ${SERVICES[service].name}.`, 502);
  if (r.status < 400 || fine.includes(r.status)) return { status: r.status, data: typeof r.data === 'string' && r.data ? JSON.parse(r.data) : r.data || {} };
  if (r.status === 401 || r.status === 403) throw new Oops(`${SERVICES[service].name} did not allow this change. In More, Connections, disconnect it, connect it again, and allow changes on the login page.`, 502);
  if (r.status === 404 || r.status === 410) throw new Oops(`This is no longer in ${SERVICES[service].name}.`, 409);
  throw new Oops(`${SERVICES[service].name} gave an error (${r.status}). Nothing was changed.`, 502);
}
/** Which calendar: the one on the card, otherwise the first that is connected. */
export async function calendarOf(env, wish) {
  const c = await connected(env), list = ['googlecalendar', 'outlook'].filter((s) => c[s]);
  if (!list.length) throw new Oops('Connect your calendar first: More, Connections.', 409);
  return list.includes(wish) ? wish : list[0];
}
const times = (e, tz) => ({ start: { dateTime: at(e.day, e.start), timeZone: tz }, end: { dateTime: at(e.day, e.end), timeZone: tz } });

/** Puts an event in. The key comes from the card, so pressing twice cannot make it twice. Nobody is invited. */
export async function createEvent(env, key, e, tz) {
  const service = await calendarOf(env, e.service), hex = key.toLowerCase().replace(/[^a-f0-9]/g, '');
  if (service === 'googlecalendar') {
    const body = { summary: e.title, ...(e.place ? { location: e.place } : {}), ...times(e, tz) }, r = await call(env, service, 'POST', 'events?sendUpdates=none', { id: hex, ...body }, [409]);
    // It was there before and you took it out: then it comes back.
    if (r.status === 409) await call(env, service, 'PATCH', `events/${hex}?sendUpdates=none`, { status: 'confirmed', ...body });
    return { service, ref: hex };
  }
  const { data } = await call(env, service, 'POST', 'events', { subject: e.title, ...times(e, tz), ...(e.place ? { location: { displayName: e.place } } : {}), transactionId: `${hex}-${e.tries || 0}` });
  if (!data.id) throw new Oops('Outlook did not confirm the event. Look in your calendar before you try again.', 502);
  return { service, ref: data.id };
}
export const moveEvent = (env, e, tz) => call(env, e.service, 'PATCH', `events/${encodeURIComponent(e.ref)}${e.service === 'googlecalendar' ? '?sendUpdates=none' : ''}`, times(e, tz));
/** Only for events that a card made. */
export const removeEvent = (env, { service, ref }) => call(env, service, 'DELETE', `events/${encodeURIComponent(ref)}${service === 'googlecalendar' ? '?sendUpdates=none' : ''}`, undefined, [404, 410]);

// ---------- drafts ----------
const b64 = (s) => { let x = ''; for (const b of new TextEncoder().encode(s)) x += String.fromCharCode(b); return btoa(x); };
const line = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();
/** A subject with other letters than English, in pieces that every mail program can read. */
const head = (s) => { if (/^[\x20-\x7e]*$/.test(s)) return s; const out = []; let x = ''; for (const c of s) { if (new TextEncoder().encode(x + c).length > 42) { out.push(x); x = ''; } x += c; } return [...out, x].map((p) => `=?UTF-8?B?${b64(p)}?=`).join('\r\n '); };
/** Saves a draft in your mailbox. In Gmail as an answer inside the same conversation. You send it yourself. */
export async function createDraft(env, d) {
  const c = await connected(env), [from, mail] = [String(d.mail || '').split(':')[0], String(d.mail || '').split(':').slice(1).join(':')], service = ['gmail', 'outlook'].includes(from) && c[from] ? from : c.gmail ? 'gmail' : c.outlook ? 'outlook' : null;
  if (!service) throw new Oops('Connect your email first: More, Connections.', 409);
  if (service === 'gmail') {
    let thread, first;
    if (from === 'gmail' && mail) { const { data } = await call(env, 'gmail', 'GET', `messages/${encodeURIComponent(mail)}?format=metadata&metadataHeaders=Message-ID`); thread = data.threadId; first = line(data.payload?.headers?.find((h) => h.name.toLowerCase() === 'message-id')?.value); }
    const raw = [d.to ? `To: ${line(d.to)}` : null, `Subject: ${head(line(d.subject || d.title))}`, first ? `In-Reply-To: ${first}` : null, first ? `References: ${first}` : null, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(d.text.replace(/\r?\n/g, '\r\n')).replace(/.{76}/g, '$&\r\n')].filter((x) => typeof x === 'string').join('\r\n');
    const { data } = await call(env, 'gmail', 'POST', 'drafts', { message: { raw: b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), ...(thread ? { threadId: thread } : {}) } });
    return { service, ref: data.id };
  }
  const { data } = await call(env, 'outlook', 'POST', 'messages', { subject: line(d.subject || d.title), body: { contentType: 'text', content: d.text }, ...(d.to ? { toRecipients: [{ emailAddress: { address: line(d.to) } }] } : {}) });
  return { service, ref: data.id };
}
export const removeDraft = (env, { service, ref }) => call(env, service, 'DELETE', `${service === 'gmail' ? 'drafts' : 'messages'}/${encodeURIComponent(ref)}`, undefined, [404, 410]);
