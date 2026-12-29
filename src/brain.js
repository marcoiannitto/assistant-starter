// v.0.4.0 2026-12-29 | The AI brain. The ONLY file that talks to an AI model, so changing the brain changes nothing else.
// The rest of the app uses one plain format:
//   ask:    {system, messages, tools: [{name, description, input_schema}]}
//   answer: {text, calls: [{id, name, args}], used: [in, out], raw}
//   messages: {role: 'user', text} | {role: 'assistant', text, calls, raw} | {role: 'tools', results: [{id, name, out}]}
// New provider: give it a line in BRAINS. If it speaks one of the known dialects you are done.
import { unlock } from './auth.js';
import { get, one, Oops, run } from './db.js';

export const BRAINS = {
  cloudflare: { name: 'Built-in (Cloudflare)', dialect: 'workers', needsKey: false, about: 'Free daily allowance, no extra account. A good start.',
    models: ['@cf/zai-org/glm-4.7-flash', '@cf/moonshotai/kimi-k2.5', '@cf/qwen/qwen3-30b-a3b-fp8'] },
  claude: { name: 'Claude', dialect: 'anthropic', url: 'https://api.anthropic.com/v1', needsKey: true, keyPage: 'https://platform.claude.com/settings/keys', about: 'By Anthropic. Pay for what you use.', prefer: /sonnet/ },
  chatgpt: { name: 'ChatGPT', dialect: 'responses', url: 'https://api.openai.com/v1', needsKey: true, keyPage: 'https://platform.openai.com/api-keys', about: 'By OpenAI. Pay for what you use.', prefer: /^gpt-[\d.]+-sol$/, only: /^gpt-\d/ },
  kimi: { name: 'Kimi', dialect: 'chat', url: 'https://api.moonshot.ai/v1', needsKey: true, keyPage: 'https://platform.kimi.ai/console/api-keys', about: 'By Moonshot AI. Pay for what you use.', prefer: /^kimi-k/ },
  own: { name: 'Private or other', dialect: 'chat', needsKey: false, ownUrl: true, about: 'Any model with an OpenAI-compatible address, for example your company\'s own.' },
};
const MAX_OUT = 4000;

export async function brainOf(env) {
  const b = (await get(env, 'brain', true)) || { id: 'cloudflare', model: BRAINS.cloudflare.models[0] };
  return { ...BRAINS[b.id], ...b, key: b.id === 'cloudflare' ? null : await unlock(env, `key_${b.id}`) };
}

async function post(brain, path, body, headers) {
  let res;
  try {
    res = await fetch(brain.url.replace(/\/+$/, '') + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  } catch (e) {
    throw new Oops(e.name === 'TimeoutError' ? `${brain.name} took too long to answer. Try again.` : `Could not reach ${brain.name}. Check the address in More, AI brain.`, 502);
  }
  if (res.ok) return res.json();
  const text = (await res.text()).slice(0, 600);
  const err = new Oops(explain(brain, res.status, text), 502);
  err.detail = text; err.code = res.status;
  console.error('brain', brain.id, res.status, text.slice(0, 200));
  throw err;
}
function explain(brain, status, text) {
  if (status === 401 || status === 403) return `${brain.name} did not accept the key. Check it in More, AI brain.`;
  if (status === 402 || /credit|balance|quota|billing/i.test(text)) return `Your ${brain.name} account has no credit left. Top it up on their website, or choose another brain.`;
  if (status === 404) return `${brain.name} does not know the model "${brain.model}". Choose another one in More, AI brain.`;
  if (status === 429) return `${brain.name} is busy or you reached its limit. Wait a minute and try again.`;
  return `${brain.name} gave an error (${status}). Try again, or choose another model.`;
}
const parse = (s) => { if (s && typeof s === 'object') return s; try { return JSON.parse(s || '{}'); } catch { return { _broken: true }; } };
const bearer = (b) => (b.key ? { authorization: `Bearer ${b.key}` } : {});
const plain = (s) => String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();

// ---------- how each dialect writes the conversation ----------
const chatMessages = (system, messages) => [{ role: 'system', content: system }, ...messages.flatMap((m) =>
  m.role === 'user' ? [{ role: 'user', content: m.text }]
    : m.role === 'tools' ? m.results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.out }))
      : [m.raw || { role: 'assistant', content: m.text || '' }])];
const chatTools = (tools) => (tools?.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })), tool_choice: 'auto' } : {});
const chatAnswer = (msg, usage) => ({
  text: plain(msg.content), raw: msg,
  calls: (msg.tool_calls || []).map((c) => ({ id: c.id, name: c.function.name, args: parse(c.function.arguments) })),
  used: [usage?.prompt_tokens || 0, usage?.completion_tokens || 0],
});

const DIALECTS = {
  async anthropic(b, { system, messages, tools }) {
    const r = await post(b, '/messages', {
      model: b.model, max_tokens: MAX_OUT,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      ...(tools?.length ? { tools } : {}),
      messages: messages.map((m) => m.role === 'user' ? { role: 'user', content: m.text }
        : m.role === 'tools' ? { role: 'user', content: m.results.map((x) => ({ type: 'tool_result', tool_use_id: x.id, content: x.out })) }
          : { role: 'assistant', content: m.raw || m.text || '(no text)' }),
    }, { 'x-api-key': b.key, 'anthropic-version': '2023-06-01' });
    const u = r.usage || {};
    return { raw: r.content, text: plain(r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n')),
      calls: r.content.filter((c) => c.type === 'tool_use').map((c) => ({ id: c.id, name: c.name, args: c.input || {} })),
      used: [(u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.output_tokens || 0] };
  },

  async responses(b, { system, messages, tools }) {
    const body = {
      model: b.model, instructions: system, max_output_tokens: MAX_OUT * 2, store: false, include: ['reasoning.encrypted_content'],
      ...(tools?.length ? { tools: tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.input_schema, strict: false })) } : {}),
      input: messages.flatMap((m) => m.role === 'user' ? [{ role: 'user', content: m.text }]
        : m.role === 'tools' ? m.results.map((x) => ({ type: 'function_call_output', call_id: x.id, output: x.out }))
          : m.raw || [{ role: 'assistant', content: m.text || '' }]),
    };
    let r;
    try { r = await post(b, '/responses', body, bearer(b)); } catch (e) {
      if (e.code !== 400 || !/include|encrypted|reasoning/i.test(e.detail || '')) throw e; // models without reasoning refuse this extra
      delete body.include; r = await post(b, '/responses', body, bearer(b));
    }
    const out = r.output || [];
    return { raw: out, text: plain(out.filter((o) => o.type === 'message').flatMap((o) => o.content).filter((c) => c.type === 'output_text').map((c) => c.text).join('\n')),
      calls: out.filter((o) => o.type === 'function_call').map((o) => ({ id: o.call_id, name: o.name, args: parse(o.arguments) })),
      used: [r.usage?.input_tokens || 0, r.usage?.output_tokens || 0] };
  },

  async chat(b, { system, messages, tools }) {
    const body = { model: b.model, messages: chatMessages(system, messages), max_tokens: MAX_OUT * 2, ...chatTools(tools) };
    let r;
    try { r = await post(b, '/chat/completions', body, bearer(b)); } catch (e) {
      if (e.code !== 400 || !/max_completion_tokens/.test(e.detail || '')) throw e;
      delete body.max_tokens; r = await post(b, '/chat/completions', { ...body, max_completion_tokens: MAX_OUT * 2 }, bearer(b));
    }
    const msg = r.choices?.[0]?.message;
    if (!msg) throw new Oops(`${b.name} sent an answer the app could not read. Try another model.`, 502);
    return chatAnswer(msg, r.usage);
  },

  async workers(b, { system, messages, tools }, env) {
    if (!env.AI) throw new Oops('The built-in AI is not connected. Choose another brain in More, AI brain.', 502);
    let r;
    try { r = await env.AI.run(b.model, { messages: chatMessages(system, messages), max_tokens: MAX_OUT, ...chatTools(tools) }); } catch (e) {
      console.error('workers ai', e.message);
      throw new Oops(/neuron|allocation|4006|limit/i.test(e.message) ? 'Today\'s free AI allowance is used up. It starts again at 00:00 UTC, or choose another brain in More, AI brain.' : 'The built-in AI gave an error. Try again, or choose another model.', 502);
    }
    if (r?.choices?.[0]?.message) return chatAnswer(r.choices[0].message, r.usage);
    // Older models answer in a shorter form
    const calls = (r?.tool_calls || []).map((c, i) => ({ id: c.id || `call_${i}_${Date.now()}`, name: c.name || c.function?.name, args: parse(c.arguments ?? c.function?.arguments) }));
    return { text: plain(r?.response), calls, used: [r?.usage?.prompt_tokens || 0, r?.usage?.completion_tokens || 0],
      raw: { role: 'assistant', content: r?.response || '', ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) } };
  },
};

/** Loads the brain and checks key and daily limit, once for a whole piece of work. */
export async function wake(env) {
  const b = await brainOf(env); await allowed(env, b); return b;
}
async function allowed(env, b) {
  const day = new Date().toISOString().slice(0, 10);
  if (b.needsKey && !b.key) throw new Oops(`Your assistant needs a ${b.name} key. Add it in More, AI brain.`, 409);
  const limit = Number(await get(env, 'daily_limit') || 200);
  if (((await one(env, 'SELECT calls FROM usage WHERE day = ?', day))?.calls || 0) >= limit) throw new Oops(`Your assistant reached your own limit of ${limit} AI calls today. You can raise it in More, AI brain.`, 429);
}
/** One question to the brain. Counts what was used. */
export async function think(env, question, b, checked = false) {
  if (!checked) await allowed(env, b);
  const day = new Date().toISOString().slice(0, 10), a = await DIALECTS[b.dialect](b, question, env);
  await run(env, 'INSERT INTO usage (day, calls, tokens_in, tokens_out) VALUES (?1, 1, ?2, ?3) ON CONFLICT(day) DO UPDATE SET calls = calls + 1, tokens_in = tokens_in + ?2, tokens_out = tokens_out + ?3', day, a.used[0], a.used[1]);
  return a;
}

/** The models this key can use, straight from the provider, so the list never goes out of date. */
export async function models(b) {
  if (b.models) return { models: b.models, best: b.models[0] };
  let res;
  try { res = await fetch(b.url.replace(/\/+$/, '') + '/models' + (b.dialect === 'anthropic' ? '?limit=100' : ''), { headers: b.dialect === 'anthropic' ? { 'x-api-key': b.key, 'anthropic-version': '2023-06-01' } : bearer(b), signal: AbortSignal.timeout(20000) }); } catch { throw new Oops(`Could not reach ${b.name}. Check the address.`, 502); }
  if (!res.ok) throw new Oops(explain(b, res.status, (await res.text()).slice(0, 300)), 502);
  const list = ((await res.json()).data || []).sort((x, y) => String(y.created ?? y.created_at ?? '').localeCompare(String(x.created ?? x.created_at ?? ''))).map((m) => m.id).filter((m) => !b.only || b.only.test(m));
  return { models: list, best: list.find((m) => b.prefer?.test(m)) || list[0] || '' };
}

/** The same short exam for every brain: does it answer, does it use a tool, does it get a date right? */
export async function exam(env, b) {
  const t0 = Date.now(), tool = { name: 'add_task', description: 'Add one task to the list.', input_schema: { type: 'object', properties: { title: { type: 'string' }, day: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM, 24 hours' } }, required: ['title', 'day', 'time'] } };
  const a = await think(env, { system: 'Today is Wednesday 2026-03-04. You manage a task list. Use the tool to add tasks.', messages: [{ role: 'user', text: 'Call Anna this Friday at 3 in the afternoon.' }], tools: [tool] }, b);
  const c = a.calls.find((x) => x.name === 'add_task');
  return { seconds: Math.round((Date.now() - t0) / 100) / 10, answers: true, tools: !!c, dates: c?.args.day === '2026-03-06' && /^15:00/.test(c?.args.time || '') };
}
