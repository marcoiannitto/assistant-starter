// v.0.6.1 2026-12-31 | npm test. Connections, the morning, the evening and reminders.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { client, ME, say, script, use } from './fake.js';
import { fakeHub } from './hub.js';
import { evening, runDue } from '../src/skills.js';
import { localNow } from '../src/clock.js';

const real = globalThis.fetch; afterEach(() => { globalThis.fetch = real; });
const fresh = async (...on) => {
  const c = client(), hub = fakeHub(); globalThis.fetch = hub.fetch; on.forEach((x) => hub.on.add(x));
  await c.post('/login', { password: c.env.APP_PASSWORD }); await c.put('/profile', ME);
  assert.equal((await c.put('/connect/key', { key: 'ak_goodkey123' })).status, 200); await c.get('/connect');
  return { ...c, hub };
};
test('the key is proven, stored locked and never sent back', async () => {
  const c = await fresh(); assert.equal((await c.put('/connect/key', { key: 'ak_wrongkey999' })).status, 502);
  assert.ok(!JSON.stringify((await c.env.DB.prepare('SELECT * FROM settings').all()).results).includes('goodkey'));
  for (const p of ['/connect', '/export', '/start']) assert.ok(!JSON.stringify((await c.get(p)).data).includes('goodkey'));
});
test('the login page is only opened at the service itself', async () => {
  const c = await fresh(); assert.equal((await c.post('/connect/login', { service: 'gmail' })).data.url, 'https://app.composio.dev/link/lt_1');
  assert.equal(c.hub.log.at(-1).body.callback_url, 'https://me.example/?back=connect'); assert.equal((await c.post('/connect/login', { service: 'constructor' })).status, 404);
  const f = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).endsWith('/link') ? new Response(JSON.stringify({ redirect_url: 'https://composio.dev.evil.example/x' })) : f(u, o));
  assert.equal((await c.post('/connect/login', { service: 'gmail' })).status, 502);
});
test('logged in shows as connected, a login that was not finished does not', async () => {
  const c = await fresh(), on = async () => (await c.get('/connect')).data.services.filter((s) => s.on).map((s) => s.id); assert.deepEqual(await on(), []);
  c.hub.half.add('outlook'); assert.deepEqual(await on(), []); c.hub.on.add('gmail'); assert.deepEqual(await on(), ['gmail']); assert.equal((await c.get('/connect/check')).data.mails.length, 2);
});
test('meetings land on the right day and hour, declined ones do not', async () => {
  const c = await fresh('googlecalendar', 'outlook'); await c.post('/connect/sync', {});
  const e = (await c.get('/today')).data.events, by = Object.fromEntries(e.map((x) => [x.title, x]));
  assert.deepEqual([by.Board.start, by.Board.end], [600, 690]); assert.deepEqual([by['Client call'].start, by['Client call'].end], [900, 930]); // 07:00 UTC
  assert.equal(by['No thanks'], undefined); assert.equal(e.filter((x) => x.title === 'Trip').length, 2);
  assert.equal((await c.post('/connect/sync', {})).data.synced, false); await c.post('/connect/sync', { force: true }); assert.equal((await c.get('/today')).data.events.length, e.length);
  await c.del('/connect/service/outlook'); assert.ok(!(await c.get('/today')).data.events.some((x) => x.title === 'Client call')); assert.deepEqual((await c.get('/today')).data.linked, ['googlecalendar']);
});
test('it only ever reads', async () => {
  const c = await fresh('gmail', 'googlecalendar', 'outlook');
  c.env.AI = script(use('check_mail', {}), use('read_mail', { id: '[gmail:m1000]' }), use('read_mail', { id: 'gmail:../../drafts' }), say('ok')).AI;
  await c.post('/chat', { message: 'what is new' }); await c.post('/connect/sync', { force: true });
  const p = c.hub.log.filter((x) => x.path.endsWith('/proxy_execute')); assert.ok(p.length > 5);
  for (const x of p) { assert.equal(x.body.method, 'GET'); assert.equal(x.body.body, undefined); assert.ok(!x.body.endpoint.includes('draft')); }
});
test('morning: mails become proposals that wait, and are not repeated the next day', async () => {
  const c = await fresh('gmail', 'googlecalendar'), hour = Math.floor(localNow(ME.timezone).min / 60), b = (await c.get('/skills')).data.skills.find((x) => x.id === 'starter-brief');
  assert.equal(b.waits, 0); await c.put(`/skills/${b.id}`, { ...b, hour, days: '1234567' }); await c.put('/profile', { alone: { add_tasks: true } });
  let s = script(use('add_tasks', { tasks: [{ title: 'Answer Anna: price for the second machine', minutes: 15 }] }), say('Anna waits.')); c.env.AI = s.AI;
  assert.equal(await runDue(c.env), 1); assert.match(s.seen[0].messages.at(-1).content, /\[gmail:m1000\].*Anna Lee.*second machine/);
  const p = (await c.get('/today')).data; assert.equal(p.prepared[0].cards[0].state, 'waiting'); assert.equal(p.tasks.length, 0); assert.equal(p.problem, null);
  s = script(say('Quiet.')); c.env.AI = s.AI; await c.post(`/skills/${b.id}/use`); assert.match(s.seen[0].messages.at(-1).content, /New mails: none/);
});
test('morning without mail access still gives the plan and says what is wrong', async () => {
  const c = await fresh('gmail'), f = globalThis.fetch; await c.post('/tasks', { title: 'T', minutes: 30 });
  globalThis.fetch = async (u, o) => (String(u).endsWith('proxy_execute') ? new Response(JSON.stringify({ result_type: 'completed', status: 401 })) : f(u, o)); c.env.AI = script(say('Plan')).AI;
  assert.equal((await c.post('/skills/starter-brief/use')).status, 200); assert.match((await c.get('/today')).data.problem, /needs a new login/);
});
test('evening: asked once a day after work, the answer becomes tasks', async () => {
  const c = await fresh(), p = { ...ME }, day = localNow(ME.timezone).day;
  assert.equal((await evening(c.env, p, { day, min: 1079 })).due, false); assert.equal((await evening(c.env, p, { day, min: 1080 })).due, true); assert.equal((await evening(c.env, { ...p, days: [] }, { day, min: 1200 })).due, false);
  const s = script(use('add_tasks', { tasks: [{ title: 'Call the supplier', minutes: 15 }] }), say('One task.')); c.env.AI = s.AI;
  assert.equal((await c.post('/evening', { text: 'call the supplier' })).data.cards, 1); assert.match(s.seen[0].messages.at(-1).content, /When I name no day, use \d{4}-\d\d-\d\d/);
  assert.equal((await evening(c.env, p, { day, min: 1200 })).due, false); assert.equal((await c.get('/today')).data.prepared[0].title, 'For tomorrow');
  await c.put('/evening', { hour: 'off' }); assert.equal((await c.get('/today')).data.evening.off, true); assert.equal((await c.put('/evening', { hour: 3 })).status, 400);
});
test('reminders: correctly signed, no content on the way, dead devices are removed', async () => {
  const c = await fresh(), { key } = (await c.get('/push')).data, sent = [];
  assert.equal((await c.post('/push', { endpoint: 'http://x.example' })).status, 400);
  await c.post('/push', { endpoint: 'https://push.example/a' }); await c.post('/push', { endpoint: 'https://push.example/gone' });
  globalThis.fetch = async (u, o) => { sent.push([u, o]); return new Response(null, { status: u.endsWith('gone') ? 410 : 201 }); };
  assert.equal((await c.post('/push/test')).data.sent, 1); const [, o] = sent.find(([u]) => u.endsWith('/a')); assert.equal(o.body, undefined);
  const [, t, k] = /^vapid t=(\S+), k=(\S+)$/.exec(o.headers.authorization), [a, b, sig] = t.split('.'), un = (x) => Buffer.from(x, 'base64url'); assert.equal(k, key);
  const pub = await crypto.subtle.importKey('raw', un(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, un(sig), Buffer.from(`${a}.${b}`)));
  assert.deepEqual([JSON.parse(un(b)).aud, JSON.parse(un(b)).sub], ['https://push.example', 'https://me.example']); assert.equal((await c.get('/push')).data.devices, 1); assert.equal((await c.get('/nudge')).data.title, 'It works');
});
