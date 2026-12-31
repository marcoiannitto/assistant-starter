// v.0.7.0 2026-12-31 | npm test. Agents that read the inbox, start with a button, and workflows that would otherwise wait for a pasted text for ever.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFlow, EXAMPLES, instructionText, isSelf, useMailbox, wantsMail } from '../public/flow.js';
import { client, ME, say, script, use } from './fake.js';
import { fakeHub } from './hub.js';

const real = globalThis.fetch; afterEach(() => { globalThis.fetch = real; });
const I = EXAMPLES.find((e) => e.key === 'inbox');
/** Exactly what a first user built with own words in v.0.6.0 */
const FIRST = { name: 'Email summary', about: '', flow: [{ type: 'start', when: 'give', text: 'You tell me you want a summary of the last 10 unread emails and you need to know which ones need action.', ask: 'Paste the text, or add the file.' },
  { type: 'get', text: 'it reads the last 10 unread emails.', fields: ['unread email'] }, { type: 'check', text: 'it checks if there are any unread emails.', rule: 'filled', field: 'unread email', stop: false }, { type: 'do', text: 'it makes a summary of the last 10 unread emails and tells which ones need action.', work: 'answer' }] };
const fresh = async (a, ...on) => {
  const c = client(), hub = fakeHub(); globalThis.fetch = hub.fetch; on.forEach((x) => hub.on.add(x));
  await c.post('/login', { password: c.env.APP_PASSWORD }); await c.put('/profile', ME);
  if (on.length) { await c.put('/connect/key', { key: 'ak_goodkey123' }); await c.get('/connect'); }
  const agent = a && (await c.post('/agents', a)).data.agent, ai = (...x) => { const s = script(...x); c.env.AI = s.AI; return s; };
  const go = async (practice = false) => { const r = await c.post(`/agents/${agent.id}/work`, { practice }); return r.status === 200 ? (await c.get(`/runs/${r.data.id}`)).data.run : r; };
  return { ...c, hub, agent, ai, go };
};
const sort = (...l) => use('sort_mails', { mails: l.map(([number, needs_action, summary, todo]) => ({ number: String(number), needs_action, summary, todo })) });

test('a workflow about the own inbox that waits for a pasted text is noticed and can be turned around', () => {
  assert.ok(wantsMail(FIRST)); const f = cleanFlow(useMailbox(FIRST).flow);
  assert.deepEqual(f.map((s) => s.type), ['start', 'get', 'do']); assert.equal(f[0].when, 'press'); assert.equal(f[1].from, 'inbox'); assert.equal(f[1].count, 10); assert.ok(!wantsMail({ ...FIRST, flow: f }));
  assert.equal(cleanFlow(useMailbox({ ...FIRST, about: 'my mails that nobody did not answer' }).flow)[1].from, 'waiting');
  for (const e of EXAMPLES) assert.ok(!wantsMail(e), e.name);
  assert.match(instructionText({ name: 'x', flow: f }), /unread mails in my inbox, at most 10[\s\S]*need action[\s\S]*when I press the button/);
  assert.throws(() => cleanFlow([I.flow[0], I.flow[1], { type: 'get', text: 'x', from: 'waiting' }, I.flow[2]]), /one place for mails/); assert.equal(cleanFlow([I.flow[0], { ...I.flow[1], count: 99 }, I.flow[2]])[1].count, 15);
});
test('own words about the inbox never become an agent that waits, even when the AI gets it wrong', async () => {
  const c = await fresh(); c.ai(use('workflow', { name: 'Email summary', about: 'A summary', steps: FIRST.flow }));
  const p = (await c.post('/agents/propose', { text: 'I want a summary of my last 5 unread emails and which need action' })).data; assert.ok(isSelf(p.flow)); assert.equal(p.flow[1].from, 'inbox'); assert.equal(p.about, 'A summary');
  c.ai(use('workflow', { name: 'Invoice', about: 'x', steps: EXAMPLES.find((e) => e.key === 'invoice').flow })); assert.ok(!isSelf((await c.post('/agents/propose', { text: 'I get an invoice as a file and check the amount' })).data.flow));
});
test('the button reads unread mails, puts each in its place, and changes nothing in the mailbox', async () => {
  const c = await fresh(I, 'gmail'), s = c.ai(use('read_mail', { number: '1' }), sort([1, true, 'She asks for a price', 'Send the price by Friday'], [2, false, 'Advertising']), say('One mail needs you.')), r = await c.go(), x = r.results[0];
  assert.equal(r.state, 'done'); assert.equal(x.from, 'inbox'); assert.equal(x.trial, false); assert.equal(x.text, 'One mail needs you.');
  assert.deepEqual(x.log.map((l) => l.did).sort(), ['action', 'info']); assert.equal(x.log.find((l) => l.did === 'action').todo, 'Send the price by Friday'); assert.equal(x.log.find((l) => l.did === 'info').todo, '');
  assert.deepEqual(s.seen[0].tools.map((t) => t.function.name), ['read_mail', 'sort_mails']); assert.match(s.seen[0].messages.at(-1).content, /Unread mails:\n1\. received 0 days ago from/);
  const asked = c.hub.log.filter((l) => l.path.endsWith('/proxy_execute')); assert.ok(asked.every((l) => l.body.method === 'GET')); assert.ok(asked.some((l) => decodeURIComponent(l.body.endpoint).includes('is:unread')));
  assert.equal((await c.put(`/agents/${c.agent.id}/on`, { on: true })).status, 400);
});
test('Outlook: unread is asked in the way Microsoft wants it', async () => {
  const c = await fresh(I, 'outlook'); c.ai(sort([1, true, 'A contract', 'Sign it']), say('.')); await c.go();
  assert.ok(c.hub.log.some((l) => l.body?.endpoint && /receivedDateTime ge 2000-01-01T00:00:00Z and isRead eq false/.test(decodeURIComponent(l.body.endpoint))));
});
test('an AI that only talks gets a second chance, and what it still forgets is shown', async () => {
  const c = await fresh(I), s = c.ai(say('You have some mails.'), sort([1, true, 'a', 'b'], [2, false, 'c']), say('Done.')), x = (await c.go(true)).results[0];
  assert.match(s.seen[1].messages.at(-1).content, /Only these are left: 1, 2, 3, 4, 5, 6/); assert.deepEqual(x.log.map((l) => l.did), ['action', 'info', 'none', 'none', 'none', 'none']); assert.match(x.log[2].why, /Look at it yourself/);
});
test('answers from the inbox: overview and drafts together, no draft to a machine', async () => {
  const a = { ...I, flow: [I.flow[0], I.flow[1], I.flow[2], { type: 'do', text: 'Write the answer', work: 'draft', how: 'Short' }] }, c = await fresh(a);
  c.ai(sort([1, true, 'Confirm', 'Answer'], [2, false, 'n'], [3, true, 'Pay', 'Pay'], [4, false, 'n'], [5, false, 'n'], [6, true, 'Lunch', 'Answer']), use('write_draft', { number: '1', text: 'Dear Anna', why: 'x' }), say('ok')); const r = await c.go(true), x = r.results[0];
  assert.equal(x.log[0].did, 'made'); assert.equal(x.log[0].todo, 'Answer'); assert.equal(r.cards[0].data.to, 'anna@northline.example'); assert.equal(r.cards[0].data.subject, 'Re: Offer for the packing machine');
});
test('without a mailbox the button and the chat say what to do', async () => {
  const c = await fresh(I); const r = await c.go(); assert.equal(r.status, 409); assert.match(r.data.error, /Connect your email first/);
  const s = c.ai(say('ok')); await c.post('/chat', { message: 'check my mail' }); assert.match(s.seen[0].messages[0].content, /No mailbox is connected[\s\S]*More, Connections/);
});
test('at a set time: the same mail gets no second draft, another one still does', async () => {
  const { runAgents } = await import('../src/selfrun.js'), { localNow } = await import('../src/clock.js');
  const c = await fresh({ ...I, flow: [{ type: 'start', text: 'x', when: 'time', days: '1234567', hour: Math.floor(localNow(ME.timezone).min / 60), again: 7 }, I.flow[1], { type: 'do', text: 'Answer', work: 'draft' }] }, 'gmail');
  const at = async (...x) => { const s = c.ai(...x); await c.env.DB.prepare("UPDATE agents SET state = 'on', last_run = NULL").run(); assert.equal(await runAgents(c.env), 1); return s; };
  await at(use('write_draft', { number: '1', text: 'Hi', why: 'x' }), use('leave_out', { mails: [{ number: '2', why: 'n' }] }), say('.')); assert.match((await c.env.DB.prepare('SELECT who FROM handled').all()).results[0].who, /^gmail:/);
  const s = await at(use('leave_out', { mails: [{ number: '1', why: 'n' }] }), say('.')); assert.match(s.seen[0].messages.at(-1).content, /\n1\. received/); assert.ok(!/\n2\. received/.test(s.seen[0].messages.at(-1).content));
});
