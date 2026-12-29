// v.0.1.0 2026-12-29 | npm test. Every AI brain must do the same job: a tool call, the result back, a final answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { client, ME } from './fake.js';

const real = globalThis.fetch;
const task = { tasks: [{ title: 'Call Anna', minutes: 15 }] };
async function round(id, url, answers, check, extra = {}) {
  const c = client(), sent = [];
  globalThis.fetch = async (u, o) => { sent.push({ u: String(u), h: o.headers, b: JSON.parse(o.body) }); const a = answers.shift(); return new Response(JSON.stringify(a.body ?? a), { status: a.status || 200 }); };
  try {
    await c.post('/login', { password: c.env.APP_PASSWORD }); await c.put('/profile', ME);
    assert.equal((await c.put('/brain', { id, model: 'm1', key: 'KEY', ...extra })).status, 200);
    const r = await c.post('/chat', { message: 'call Anna' });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.message.cards[0].data.title, 'Call Anna'); assert.equal(r.data.message.text, 'Ready.');
    assert.ok(sent[0].u.startsWith(url), sent[0].u); check(sent);
  } finally { globalThis.fetch = real; }
}
test('Claude', () => round('claude', 'https://api.anthropic.com/v1/messages', [
  { content: [{ type: 'thinking', thinking: 'x', signature: 's' }, { type: 'tool_use', id: 't1', name: 'add_tasks', input: task }], usage: { input_tokens: 5, output_tokens: 5 } }, { content: [{ type: 'text', text: 'Ready.' }], usage: {} }],
(s) => { assert.equal(s[0].h['x-api-key'], 'KEY'); const m = s[1].b.messages; assert.equal(m[1].content[0].signature, 's'); assert.equal(m[2].content[0].tool_use_id, 't1'); }));
test('ChatGPT', () => round('chatgpt', 'https://api.openai.com/v1/responses', [
  { output: [{ type: 'reasoning', id: 'r', encrypted_content: 'e' }, { type: 'function_call', call_id: 'f1', name: 'add_tasks', arguments: JSON.stringify(task) }], usage: {} }, { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Ready.' }] }], usage: {} }],
(s) => { assert.equal(s[0].h.authorization, 'Bearer KEY'); assert.equal(s[0].b.store, false); const i = s[1].b.input; assert.equal(i[1].encrypted_content, 'e'); assert.equal(i.at(-1).call_id, 'f1'); }));
const chatCall = { choices: [{ message: { role: 'assistant', content: '', reasoning_content: 'keep', tool_calls: [{ id: 'k1', type: 'function', function: { name: 'add_tasks', arguments: JSON.stringify(task) } }] } }], usage: {} }, chatEnd = { choices: [{ message: { role: 'assistant', content: '<think>hm</think>Ready.' } }] };
test('Kimi', () => round('kimi', 'https://api.moonshot.ai/v1/chat/completions', [chatCall, chatEnd], (s) => { assert.equal(s[1].b.messages[2].reasoning_content, 'keep'); assert.equal(s[1].b.messages[3].tool_call_id, 'k1'); }));
test('private, with a model that wants another name for the length', () => round('own', 'https://ai.company.example/v1/chat/completions', [{ status: 400, body: { error: 'use max_completion_tokens' } }, chatCall, chatEnd], (s) => assert.ok(s[1].b.max_completion_tokens), { url: 'https://ai.company.example/v1/' }));
test('clear words when something is wrong', async () => {
  const c = client(); await c.post('/login', { password: c.env.APP_PASSWORD }); await c.put('/profile', ME); await c.put('/brain', { id: 'claude', model: 'm', key: 'K' });
  for (const [status, words] of [[401, /did not accept the key/], [400, /no credit/], [429, /busy/], [404, /does not know the model/]]) {
    globalThis.fetch = async () => new Response(status === 400 ? 'Your credit balance is too low' : '{}', { status });
    try { const r = await c.post('/chat', { message: 'x' }); assert.equal(r.status, 502); assert.match(r.data.error, words); } finally { globalThis.fetch = real; }
  }
  assert.equal((await c.put('/brain', { id: 'own', model: 'm', url: 'http://10.0.0.1/v1' })).status, 400);
});
