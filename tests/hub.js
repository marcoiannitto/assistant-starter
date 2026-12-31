// v.0.8.0 2026-12-31 | For the tests: a pretend connection service with a pretend Gmail, Google Calendar and Outlook.
import http from 'node:http';
export function fakeHub({ tz = '+08:00' } = {}) {
  const log = [], on = new Set(), half = new Set(), day = (n) => new Date(Date.now() + n * 864e5 + 8 * 36e5).toISOString().slice(0, 10), b64 = (s) => Buffer.from(s).toString('base64url');
  const mails = { m1000: ['Anna Lee <anna@x.example>', 'Price for the second machine', 'Hi, can you send me the price for the second machine by Friday?'], m2000: ['Shop <news@shop.example>', 'Sale', 'Only today 50% off'] };
  const upstream = (u) => {
    const p = u.pathname, q = u.searchParams;
    // Conversations: t1 waits for an answer, t2 was answered, t3 is too new, t4 went to a machine, t5 only has my own unfinished draft after it, t6 is an accepted invitation
    if (p === '/gmail/v1/users/me/threads') return { threads: ['t1', 't2', 't3', 't4', 't5', 't6'].map((id) => ({ id })) };
    if (p.startsWith('/gmail/v1/users/me/threads/')) {
      const m = (id, ago, label, from, to, subject, snippet = 'Hello') => ({ id, internalDate: String(Date.now() - ago * 864e5), labelIds: [label], snippet, payload: { headers: [{ name: 'From', value: from }, { name: 'To', value: to }, { name: 'Subject', value: subject }] } }), me = 'Sam <sam@me.example>', anna = '"Lee, Anna" <Anna@x.example>, Tom <tom@x.example>';
      return { messages: { t1: [m('m0', 7, 'INBOX', 'Anna <anna@x.example>', me, 'Offer'), m('m1000', 5, 'SENT', me, anna, 'Re: Offer', 'Do you agree with the offer?')], t2: [m('m21', 6, 'SENT', me, 'Bo <bo@x.example>', 'Q'), m('m22', 5, 'INBOX', 'Bo <bo@x.example>', me, 'Re: Q')], t3: [m('m31', 9, 'SENT', me, 'Cy <cy@x.example>', 'Old'), m('m32', 1, 'SENT', me, 'Cy <cy@x.example>', 'Re: Old')],
        t4: [m('m41', 5, 'SENT', me, 'noreply@shop.example', 'Order')], t5: [m('m2000', 4, 'SENT', me, 'Dee <dee@x.example>', 'Contract', 'Please sign'), m('m52', 1, 'DRAFT', me, 'Dee <dee@x.example>', 'Contract')], t6: [m('m61', 4, 'SENT', me, 'Eve <eve@x.example>', 'Accepted: Lunch')] }[p.split('/').pop()] };
    }
    if (p === '/v1.0/me/mailFolders/sentitems/messages') { const s = (id, c, ago, name) => ({ id, conversationId: c, subject: `About ${name}`, from: { emailAddress: { address: 'sam@me.example' } }, toRecipients: [{ emailAddress: { name, address: `${name}@y.example` } }], sentDateTime: new Date(Date.now() - ago * 864e5).toISOString(), bodyPreview: 'Can you?' }); return { value: [s('AAA11', "c'1", 4, 'Fay'), s('BBB22', 'c2', 5, 'Gus')] }; }
    if (p === '/v1.0/me/messages' && q.get('$filter')) return { value: q.get('$filter').includes("'c2'") ? [{ id: 'BBB22', sentDateTime: new Date(Date.now() - 5 * 864e5).toISOString() }, { id: 'CCC33', sentDateTime: new Date(Date.now() - 4 * 864e5).toISOString() }] : [] };
    if (p === '/gmail/v1/users/me/messages') return { messages: Object.keys(mails).map((id) => ({ id })) };
    if (p.startsWith('/gmail/v1/users/me/messages/')) { const m = mails[p.split('/').pop()]; if (!m) return null; return q.get('format') === 'full' ? { payload: { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: b64(`${m[2]}\nRegards`) } }] } } : { id: p.split('/').pop(), threadId: 'th1', internalDate: String(Date.now()), snippet: m[2], payload: { headers: [{ name: 'From', value: m[0] }, { name: 'Subject', value: m[1] }, { name: 'Message-Id', value: '<abc@x.example>' }] } }; }
    if (p.endsWith('/calendars/primary/events')) return { items: [{ id: 'evBoard', attendees: [{ self: true }, { email: 'x@x.example' }], summary: 'Board', start: { dateTime: `${day(1)}T10:00:00${tz}` }, end: { dateTime: `${day(1)}T11:30:00${tz}` } }, { summary: 'No thanks', attendees: [{ self: true, responseStatus: 'declined' }], start: { dateTime: `${day(1)}T14:00:00${tz}` }, end: { dateTime: `${day(1)}T15:00:00${tz}` } }, { id: 'evGym', summary: 'Gym', start: { dateTime: `${day(1)}T18:00:00${tz}` }, end: { dateTime: `${day(1)}T19:00:00${tz}` } }, { id: 'evTrip', summary: 'Trip', start: { date: day(2) }, end: { date: day(4) } }] };
    if (p === '/v1.0/me/calendarView') return { value: [{ id: 'evCall', isOrganizer: true, attendees: [], subject: 'Client call', showAs: 'busy', start: { dateTime: `${day(1)}T07:00:00.0000000` }, end: { dateTime: `${day(1)}T07:30:00.0000000` } }] };
    if (p === '/v1.0/me/mailFolders/inbox/messages') return { value: [{ id: 'AAMkAD=', subject: 'Contract', from: { emailAddress: { name: 'Tom', address: 'tom@x.example' } }, receivedDateTime: new Date().toISOString(), bodyPreview: 'Please sign' }] };
    return null;
  };
  /** Changes: what an app like this may do in Google and Microsoft, with their habits (a used key gives 409, also after deleting). */
  const kept = new Map(), deny = new Set(); let count = 0;
  const change = ({ method, endpoint, body, toolkit_slug }) => {
    if (deny.has(toolkit_slug)) return [403, {}];
    const u = new URL(endpoint), parts = u.pathname.split('/'), last = decodeURIComponent(parts.at(-1));
    if (method === 'POST' && /\/(events|drafts|messages)$/.test(u.pathname)) { const i = body.id || `new${++count}`; if (kept.has(i)) return [409, {}]; kept.set(i, { ...body, where: u.pathname }); return [200, { id: i }]; }
    if (!kept.has(last) && !/^ev/.test(last)) return [404, {}];
    if (method === 'PATCH') { kept.set(last, { ...kept.get(last), ...body }); return [200, { id: last }]; }
    if (method === 'DELETE') { kept.set(last, { ...kept.get(last), status: 'cancelled' }); return [204, '']; }
    return [405, {}];
  };
  const answer = (method, path, body, key) => {
    log.push({ method, path, body });
    if (key !== 'ak_goodkey123') return [401, { error: 'bad key' }];
    if (path === '/tool_router/session') return [200, { session_id: 'trs_1' }];
    if (path.startsWith('/tool_router/session/trs_1/toolkits')) return [200, { items: ['gmail', 'googlecalendar', 'outlook', 'github'].map((slug) => ({ slug, enabled: true, connected_account: on.has(slug) ? { id: `ca_${slug}`, status: 'ACTIVE' } : half.has(slug) ? { id: `ca_${slug}`, status: 'INITIATED' } : null })) }];
    if (path === '/tool_router/session/trs_1/link') return [200, { redirect_url: 'https://app.composio.dev/link/lt_1' }];
    if (path === '/tool_router/session/trs_1/proxy_execute') { const w = body.method !== 'GET' && change(body); if (w) return [200, { result_type: 'completed', status: w[0], data: w[1] }]; const r = upstream(new URL(body.endpoint, 'https://x.example')); return [200, { result_type: 'completed', status: r ? 200 : 404, data: r || {} }]; }
    if (path.startsWith('/connected_accounts/')) { if (method === 'DELETE') on.delete(path.split('ca_')[1]); return [200, {}]; }
    return [404, {}];
  };
  return { log, on, half, kept, deny, answer,
    fetch: async (u, o) => { const url = new URL(u); if (url.hostname !== 'backend.composio.dev') throw new Error('unexpected ' + u); const [s, b] = answer(o.method, url.pathname.replace('/api/v3.1', '') + url.search, o.body && JSON.parse(o.body), o.headers['x-api-key']); return new Response(JSON.stringify(b), { status: s }); },
    listen: (port) => http.createServer((q, r) => { let d = ''; q.on('data', (x) => { d += x; }).on('end', () => { const [s, b] = answer(q.method, q.url, d ? JSON.parse(d) : null, q.headers['x-api-key']); r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(b)); }); }).listen(port) };
}
