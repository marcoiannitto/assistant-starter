// v.0.8.0 2026-12-31 | npm test. What an agent may do: a power is a block, and nothing is written before you press the button.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanFlow, EXAMPLES, instructionText, powers, setPower } from '../public/flow.js';
import { client, ME, say, script, use } from './fake.js';
import { fakeHub } from './hub.js';
import { addDays, localNow } from '../src/clock.js';

const real = globalThis.fetch; afterEach(() => { globalThis.fetch = real; });
const I = EXAMPLES.find((e) => e.key === 'inbox'), D = (n) => addDays(localNow(ME.timezone).day, n);
const fresh = async (...on) => {
  const c = client(), hub = fakeHub(); globalThis.fetch = hub.fetch; on.forEach((x) => hub.on.add(x));
  await c.post('/login', { password: c.env.APP_PASSWORD }); await c.put('/profile', ME);
  if (on.length) { await c.put('/connect/key', { key: 'ak_goodkey123' }); await c.get('/connect'); await c.post('/connect/sync', { force: true }); }
  const ai = (...x) => { const s = script(...x); c.env.AI = s.AI; return s; }, writes = () => hub.log.filter((l) => l.path.endsWith('/proxy_execute') && l.body.method !== 'GET').map((l) => l.body);
  return { ...c, hub, ai, writes, chat: async (...x) => { const s = ai(...x), r = await c.post('/chat', { message: 'please' }); return { ...r.data, seen: s.seen }; } };
};
const ev = (x = {}) => use('add_event', { title: 'Lunch with Tom', day: D(3), start: '12:30', ...x });
const cards = (r) => r.cards || r.message?.cards || r.answer?.cards;

test('a power is a block: giving and taking it changes workflow and instructions', () => {
  assert.deepEqual(powers(I.flow), { mail: 'no', calendar: 'no' }); assert.match(instructionText(I), /You may not write emails or put anything in my calendar/);
  let f = setPower(I.flow, 'calendar', 'ask'); assert.equal(powers(f).calendar, 'ask'); assert.match(instructionText({ ...I, flow: f }), /propose events for my calendar[\s\S]*You may not write emails\./);
  f = setPower(f, 'mail', 'show'); assert.ok(!instructionText({ ...I, flow: f }).includes('You may not write')); f = setPower(f, 'mail', 'box'); assert.equal(powers(cleanFlow(f)).mail, 'box'); assert.equal(f.length, 5); assert.equal(powers(setPower(f, 'mail', 'show')).mail, 'show');
  assert.deepEqual(setPower(setPower(f, 'mail', 'no'), 'calendar', 'no'), I.flow); const F = EXAMPLES[0]; assert.equal(setPower(F.flow, 'calendar', 'ask').at(-1).type, 'ask');
  for (const e of EXAMPLES) for (const [w, l] of [['mail', 'box'], ['calendar', 'ask']]) assert.doesNotThrow(() => cleanFlow(setPower(e.flow, w, l)));
});
test('no block, no tool: the AI cannot even try', async () => {
  const c = await fresh('gmail', 'googlecalendar'), run = async (flow, ...x) => { const a = (await c.post('/agents', { ...I, name: 'A' + Math.random(), flow })).data.agent, s = c.ai(...x), { id } = (await c.post(`/agents/${a.id}/work`)).data; return { s, r: (await c.get(`/runs/${id}`)).data.run }; };
  const sort = use('sort_mails', { mails: [{ number: '1', needs_action: true, summary: 'a', todo: 'b' }, { number: '2', needs_action: false, summary: 'c' }] });
  const no = await run(I.flow, sort, use('add_event', { number: '1', title: 'x', day: D(2), start: '10:00' }), say('ok')); assert.deepEqual(no.s.seen[0].tools.map((t) => t.function.name), ['read_mail', 'sort_mails']); assert.match(JSON.stringify(no.s.seen[2].messages), /no tool \\"add_event/); assert.equal(no.r.cards.length, 0);
  const yes = await run(setPower(setPower(I.flow, 'calendar', 'ask'), 'mail', 'box'), sort, use('add_event', { number: '1', title: 'Call Anna', day: D(2), start: '10:00', why: 'x' }), use('write_draft', { number: '1', text: 'Grüße, Anna', why: 'x', subject: 'Prüfung der zweiten Maschine und alles was noch dazu gehört' }), say('ok'));
  assert.deepEqual(yes.r.cards.map((x) => x.kind), ['add_event', 'draft']); assert.equal(c.writes().length, 0); // nothing before the button
  await c.post(`/cards/${yes.r.cards[1].id}/save`); const m = c.writes()[0].body.message, raw = Buffer.from(m.raw, 'base64url').toString(); assert.equal(m.threadId, 'th1'); assert.match(c.writes()[0].endpoint, /\/drafts$/);
  assert.match(raw, /^To: \S+@x?\S*example\r\n/); assert.match(raw, /In-Reply-To: <abc@x.example>/); const subject = [...raw.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map((x) => Buffer.from(x[1], 'base64').toString()).join(''); assert.equal(subject, 'Prüfung der zweiten Maschine und alles was noch dazu gehört'); assert.ok(raw.split('\r\n').every((l) => l.length < 80)); assert.equal(Buffer.from(raw.split('\r\n\r\n')[1], 'base64').toString(), 'Grüße, Anna');
  await c.post(`/cards/${yes.r.cards[1].id}/undo`); assert.equal(c.writes().at(-1).method, 'DELETE');
  const show = await run(setPower(I.flow, 'mail', 'show'), sort, use('write_draft', { number: '1', text: 'Hi', why: 'x' }), say('ok')); assert.equal((await c.post(`/cards/${show.r.cards[0].id}/save`)).status, 409);
});
test('an event from the chat: card, OK, in the calendar, undo, and again', async () => {
  const c = await fresh('googlecalendar'), r = await c.chat(ev({ place: 'Harbour' }), say('Look at the card.')), [k] = cards(r); assert.equal(k.kind, 'add_event'); assert.equal(k.state, 'waiting'); assert.equal(c.writes().length, 0);
  const s = (await c.post(`/cards/${k.id}/save`, { edits: { start: '13:00', minutes: 45 } })).data.card; assert.equal(s.state, 'saved'); const w = c.writes()[0]; assert.match(w.endpoint, /calendars\/primary\/events\?sendUpdates=none$/); assert.equal(w.body.start.dateTime, `${D(3)}T13:00:00`); assert.equal(w.body.end.dateTime, `${D(3)}T13:45:00`); assert.equal(w.body.start.timeZone, ME.timezone); assert.equal(w.body.attendees, undefined); assert.match(w.body.id, /^[a-v0-9]{5,}$/);
  await c.post(`/cards/${k.id}/save`); assert.equal(c.writes().length, 1); assert.ok((await c.get('/today')).data.events.some((e) => e.title === 'Lunch with Tom'));
  await c.post(`/cards/${k.id}/undo`); assert.equal(c.hub.kept.get(w.body.id).status, 'cancelled'); assert.ok(!(await c.get('/today')).data.events.some((e) => e.title === 'Lunch with Tom'));
  assert.equal((await c.post(`/cards/${k.id}/save`)).data.card.state, 'saved'); assert.equal(c.hub.kept.get(w.body.id).status, 'confirmed');
});
test('Outlook, and a login that may not write', async () => {
  const c = await fresh('outlook'), [k] = cards(await c.chat(ev(), say('.'))); await c.post(`/cards/${k.id}/save`); const w = c.writes()[0]; assert.match(w.endpoint, /\/me\/events$/); assert.equal(w.body.subject, 'Lunch with Tom'); assert.ok(w.body.transactionId);
  c.hub.deny.add('outlook'); const [q] = cards(await c.chat(ev({ title: 'Two' }), say('.'))), x = await c.post(`/cards/${q.id}/save`); assert.equal(x.status, 502); assert.match(x.data.error, /allow changes on the login page/); c.hub.deny.clear(); assert.equal((await c.post(`/cards/${q.id}/save`)).data.card.state, 'saved');
});
test('no guessing: without a real day or time there is no event, and an overlap is named', async () => {
  const c = await fresh('googlecalendar');
  const r = await c.chat(ev({ start: '' }), ev({ day: 'Thursday' }), ev({ day: '2027-02-31' }), ev({ day: D(-1) }), ev({ start: '23:30' }), ev({ day: D(1), start: '10:30' }), say('.')); assert.equal(cards(r).length, 1); assert.deepEqual(cards(r)[0].data.clash, ['Board']); assert.match(JSON.stringify(r.seen.at(-1).messages), /overlaps with: Board/);
});
test('moving: only my own events, and undo puts it back', async () => {
  const c = await fresh('googlecalendar'), id = async (t) => String((await c.env.DB.prepare('SELECT id FROM events WHERE title = ?').bind(t).all()).results[0].id);
  const no = await c.chat(use('find_events', {}), use('move_event', { id: await id('Board'), start: '15:00' }), use('move_event', { id: await id('Trip'), day: D(5) }), say('.')); assert.equal(cards(no).length, 0); assert.match(JSON.stringify(no.seen.at(-1).messages), /Board \| with other people/); assert.match(JSON.stringify(no.seen.at(-1).messages), /Other people are in this event/);
  const [k] = cards(await c.chat(use('move_event', { id: await id('Gym'), start: '20:00' }), say('.'))); assert.equal(k.data.from.start, 1080); assert.equal(k.data.end - k.data.start, 60); await c.post(`/cards/${k.id}/save`); assert.equal(c.writes()[0].method, 'PATCH'); assert.match(c.hub.kept.get('evGym').start.dateTime, /T20:00:00$/);
  await c.post(`/cards/${k.id}/undo`); assert.match(c.hub.kept.get('evGym').start.dateTime, /T18:00:00$/);
});
test('practice never touches the real calendar or mailbox', async () => {
  const c = await fresh('gmail', 'googlecalendar'), a = (await c.post('/agents', { ...I, flow: setPower(setPower(I.flow, 'calendar', 'ask'), 'mail', 'box') })).data.agent;
  c.ai(use('sort_mails', { mails: [1, 2, 3, 4, 5, 6].map((n) => ({ number: String(n), needs_action: n === 6, summary: 's', todo: 't' })) }), use('add_event', { number: '6', title: 'Lunch', day: D(4), start: '12:30' }), use('write_draft', { number: '6', text: 'Yes', why: 'x' }), say('.'));
  const { id } = (await c.post(`/agents/${a.id}/work`, { practice: true })).data; for (const k of (await c.get(`/runs/${id}`)).data.run.cards) { assert.equal((await c.post(`/cards/${k.id}/save`)).data.card.state, 'saved'); assert.equal((await c.post(`/cards/${k.id}/undo`)).status, 200); } assert.equal(c.writes().length, 0);
});
test('a pasted text can also become an event, and without a calendar the app says what to do', async () => {
  const c = await fresh(), a = (await c.post('/agents', { name: 'Paste', flow: [{ type: 'start', text: 'A message' }, { type: 'do', text: 'Plan it', work: 'event' }] })).data.agent; c.ai(ev(), say('ok'));
  let r = (await c.post(`/agents/${a.id}/run`, { text: 'Lunch with Tom at half past twelve' })).data.run; r = (await c.post(`/runs/${r.id}/next`)).data.run; assert.equal(r.cards[0].kind, 'add_event'); const x = await c.post(`/cards/${r.cards[0].id}/save`); assert.equal(x.status, 409); assert.match(x.data.error, /Connect your calendar first/);
});
test('the writer is locked in: one user, no sending, no invitations', () => {
  for (const f of fs.readdirSync('src').filter((x) => x.endsWith('.js') && x !== 'cards.js' && x !== 'write.js')) assert.ok(!fs.readFileSync(`src/${f}`, 'utf8').includes('write.js\''), f);
  const code = fs.readFileSync('src/write.js', 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, ''); assert.ok(!/messages\/send|drafts\/send|\/send\b|sendMail|attendees|trash/i.test(code));
});
