// v.0.4.0 2026-12-29 | For the tests: a pretend connection service with a pretend Gmail, Google Calendar and Outlook.
import http from 'node:http';
export function fakeHub({ tz = '+08:00' } = {}) {
  const log = [], on = new Set(), day = (n) => new Date(Date.now() + n * 864e5 + 8 * 36e5).toISOString().slice(0, 10), b64 = (s) => Buffer.from(s).toString('base64url');
  const mails = { m1000: ['Anna Lee <anna@x.example>', 'Price for the second machine', 'Hi, can you send me the price for the second machine by Friday?'], m2000: ['Shop <news@shop.example>', 'Sale', 'Only today 50% off'] };
  const upstream = (u) => {
    const p = u.pathname, q = u.searchParams;
    if (p === '/gmail/v1/users/me/messages') return { messages: Object.keys(mails).map((id) => ({ id })) };
    if (p.startsWith('/gmail/v1/users/me/messages/')) { const m = mails[p.split('/').pop()]; if (!m) return null; return q.get('format') === 'full' ? { payload: { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: b64(`${m[2]}\nRegards`) } }] } } : { id: p.split('/').pop(), internalDate: String(Date.now()), snippet: m[2], payload: { headers: [{ name: 'From', value: m[0] }, { name: 'Subject', value: m[1] }] } }; }
    if (p.endsWith('/calendars/primary/events')) return { items: [{ summary: 'Board', start: { dateTime: `${day(1)}T10:00:00${tz}` }, end: { dateTime: `${day(1)}T11:30:00${tz}` } }, { summary: 'No thanks', attendees: [{ self: true, responseStatus: 'declined' }], start: { dateTime: `${day(1)}T14:00:00${tz}` }, end: { dateTime: `${day(1)}T15:00:00${tz}` } }, { summary: 'Trip', start: { date: day(2) }, end: { date: day(4) } }] };
    if (p === '/v1.0/me/calendarView') return { value: [{ subject: 'Client call', showAs: 'busy', start: { dateTime: `${day(1)}T07:00:00.0000000` }, end: { dateTime: `${day(1)}T07:30:00.0000000` } }] };
    if (p === '/v1.0/me/mailFolders/inbox/messages') return { value: [{ id: 'AAMkAD=', subject: 'Contract', from: { emailAddress: { name: 'Tom', address: 'tom@x.example' } }, receivedDateTime: new Date().toISOString(), bodyPreview: 'Please sign' }] };
    return null;
  };
  const answer = (method, path, body, key) => {
    log.push({ method, path, body });
    if (key !== 'ak_goodkey123') return [401, { error: 'bad key' }];
    if (path === '/tool_router/session') return [200, { session_id: 'trs_1' }];
    if (path.startsWith('/tool_router/session/trs_1/toolkits')) return [200, { items: ['gmail', 'googlecalendar', 'outlook', 'github'].map((slug) => ({ slug, connection: { is_active: on.has(slug), connected_account: on.has(slug) ? { id: `ca_${slug}` } : null } })) }];
    if (path === '/tool_router/session/trs_1/link') return [200, { redirect_url: 'https://app.composio.dev/link/lt_1' }];
    if (path === '/tool_router/session/trs_1/proxy_execute') { const r = upstream(new URL(body.endpoint, 'https://x.example')); return [200, { result_type: 'completed', status: r ? 200 : 404, data: r || {} }]; }
    if (path.startsWith('/connected_accounts/')) { if (method === 'DELETE') on.delete(path.split('ca_')[1]); return [200, {}]; }
    return [404, {}];
  };
  return { log, on, answer,
    fetch: async (u, o) => { const url = new URL(u); if (url.hostname !== 'backend.composio.dev') throw new Error('unexpected ' + u); const [s, b] = answer(o.method, url.pathname.replace('/api/v3.1', '') + url.search, o.body && JSON.parse(o.body), o.headers['x-api-key']); return new Response(JSON.stringify(b), { status: s }); },
    listen: (port) => http.createServer((q, r) => { let d = ''; q.on('data', (x) => { d += x; }).on('end', () => { const [s, b] = answer(q.method, q.url, d ? JSON.parse(d) : null, q.headers['x-api-key']); r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(b)); }); }).listen(port) };
}
