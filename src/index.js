// v.1.0.0 2026-12-31 | The server: which address does what. The work itself is in the other files.
import * as auth from './auth.js';
import { all, get, id, one, Oops, prepare, put, run, stamp } from './db.js';
import { BRAINS, brainOf, exam, models } from './brain.js';
import { cardsOf, saveCard, skipCard, undoCard } from './cards.js';
import { cleanTask, getTask, newTask, planInput, updateTask } from './tasks.js';
import { cleanProfile, EMPTY, profileOf } from './profile.js';
import { PLUGINS, pluginsOn } from './plugins/index.js';
import { answerEvening, evening, listSkills, runDue, saveSkill, starterRows, useSkill } from './skills.js';
import { instructions, work } from './agent.js';
import { localNow } from './clock.js';
import * as flows from './flows.js';
import * as selfrun from './selfrun.js';
import * as connect from './connect.js';
import * as push from './push.js';

const VERSION = '1.0.0';
const isUrl = (u) => URL.canParse(u) && (new URL(u).protocol === 'https:' || ['localhost', '127.0.0.1'].includes(new URL(u).hostname));

/** A brain made from what the settings page sends. A key that is not sent again is the saved one. */
async function draftBrain(env, b) {
  const base = Object.hasOwn(BRAINS, b.id) ? BRAINS[b.id] : null;
  if (!base) throw new Oops('Choose a brain first.');
  const d = { ...base, id: b.id, model: String(b.model || '').trim().slice(0, 200), key: String(b.key || '').trim() || await auth.unlock(env, `key_${b.id}`) };
  if (base.ownUrl) { d.url = String(b.url || '').trim(); if (!isUrl(d.url)) throw new Oops('Fill in the address of the model. It starts with https://.'); }
  if (base.needsKey && !d.key) throw new Oops(`Paste your ${base.name} key first.`);
  return d;
}
const TABLES = ['tasks', 'messages', 'prepared', 'skills', 'notes', 'agents', 'list_rows'];

const routes = {
  ...connect.routes,
  ...push.routes,
  ...flows.routes,
  ...selfrun.routes,
  'GET /start': async (env) => {
    const [p, b, on] = await Promise.all([get(env, 'profile', true), brainOf(env), pluginsOn(env)]);
    return { version: VERSION, ready: !!p, profile: p ? { ...EMPTY, ...p } : EMPTY, brain: { id: b.id, name: b.name, model: b.model }, plugins: on.map((x) => x.id) };
  },
  'PUT /profile': async (env, req, b) => {
    const first = !(await get(env, 'profile')), p = cleanProfile(b, await profileOf(env));
    await env.DB.batch([put(env, 'profile', p), ...(first ? starterRows(env, p) : [])]);
    return { profile: p };
  },

  // ---------- today ----------
  'GET /today': async (env) => {
    const p = await profileOf(env);
    const [plan, prepared, problem, done, tried] = await Promise.all([planInput(env, p), all(env, "SELECT * FROM prepared WHERE state = 'new' ORDER BY created_at DESC LIMIT 10"), get(env, 'last_problem'),
      all(env, "SELECT id, title, area FROM tasks WHERE status = 'done' AND deleted_at IS NULL AND done_at > ? ORDER BY done_at DESC LIMIT 30", new Date(Date.now() - 18 * 3600000).toISOString()),
      one(env, "SELECT (SELECT COUNT(*) FROM messages) AS chats, (SELECT COUNT(*) FROM tasks) AS tasks, (SELECT COUNT(*) FROM agents) AS own, (SELECT COUNT(*) FROM prepared) AS ran, (SELECT COUNT(*) FROM settings WHERE key = 'brain_ok') AS brain")]);
    const cards = await cardsOf(env, prepared.map((x) => x.id));
    const linked = Object.keys(await connect.connected(env));
    return { ...plan, evening: await evening(env, p, plan.now), linked, runs: await flows.openRuns(env), prepared: prepared.map((x) => ({ ...x, steps: JSON.parse(x.steps || '[]'), cards: cards.filter((c) => c.ref === x.id) })), problem, done, steps: tried };
  },
  'POST /prepared/:id/done': async (env, req, b, i) => { await env.DB.batch([env.DB.prepare("UPDATE prepared SET state = 'done' WHERE id = ?").bind(i), env.DB.prepare("UPDATE cards SET state = 'skipped' WHERE ref = ? AND state = 'waiting'").bind(i)]); return { ok: true }; },
  'DELETE /problem': async (env) => { await run(env, "DELETE FROM settings WHERE key = 'last_problem'"); return { ok: true }; },

  'POST /evening': async (env, req, b) => answerEvening(env, b.text),
  'PUT /evening': async (env, req, b) => { const h = b.hour === 'off' ? 'off' : Number(b.hour); if (h !== 'off' && !(Number.isInteger(h) && h >= 12 && h <= 23)) throw new Oops('Choose an hour between 12:00 and 23:00.'); await put(env, 'evening_hour', String(h)).run(); return { ok: true }; },

  // ---------- chat ----------
  'GET /chat': async (env) => {
    const m = (await all(env, 'SELECT * FROM messages ORDER BY created_at DESC, rowid DESC LIMIT 40')).reverse(), cards = await cardsOf(env, m.filter((x) => x.role === 'assistant').map((x) => x.id));
    return { messages: m.map((x) => ({ id: x.id, role: x.role, text: x.text, steps: JSON.parse(x.steps || '[]'), cards: cards.filter((c) => c.ref === x.id) })) };
  },
  'POST /chat': async (env, req, b) => {
    const message = String(b.message || '').trim();
    if (!message) throw new Oops('Type or say something first.');
    if (message.length > 20000) throw new Oops('That is too long for one message. Send it in parts.');
    const history = (await all(env, 'SELECT id, role, text FROM messages ORDER BY created_at DESC, rowid DESC LIMIT 12')).reverse();
    while (history.length && history[0].role !== 'user') history.shift();
    // A long message is probably pasted from somebody else, so then every change is asked first.
    const r = await work(env, { message, outside: message.length > 800, history: history.map(({ role, text }) => ({ role, text })) });
    const at = Date.now(), add = (i, role, text, steps, t) => env.DB.prepare('INSERT INTO messages (id, role, text, steps, created_at) VALUES (?,?,?,?,?)').bind(i, role, text, JSON.stringify(steps), new Date(t).toISOString());
    await env.DB.batch([add(id(), 'user', message, [], at), add(r.id, 'assistant', r.text, r.steps, at + 1)]);
    return { message: { id: r.id, role: 'assistant', text: r.text, steps: r.steps, cards: r.cards } };
  },
  'DELETE /chat': async (env) => { await run(env, 'DELETE FROM messages'); return { ok: true }; },
  'POST /cards/:id/save': async (env, req, b, i) => ({ card: await saveCard(env, i, b.edits) }),
  'POST /cards/:id/skip': async (env, req, b, i) => ({ card: await skipCard(env, i) }),
  'POST /cards/:id/undo': async (env, req, b, i) => ({ card: await undoCard(env, i) }),

  // ---------- tasks ----------
  'GET /tasks': async (env, req) => ({ tasks: new URL(req.url).searchParams.get('done')
    ? await all(env, "SELECT * FROM tasks WHERE status = 'done' AND deleted_at IS NULL ORDER BY done_at DESC LIMIT 100")
    : await all(env, "SELECT * FROM tasks WHERE status = 'open' AND deleted_at IS NULL ORDER BY due IS NULL, due, start IS NULL, start, created_at LIMIT 500") }),
  'POST /tasks': async (env, req, b) => ({ task: await newTask(env, b, await profileOf(env)) }),
  'PATCH /tasks/:id': async (env, req, b, i) => {
    const old = await getTask(env, i), f = cleanTask(b, await profileOf(env), false);
    if (('start' in f ? f.start : old.start) != null && !('due' in f ? f.due : old.due)) throw new Oops('A task with a start time also needs a day.');
    if (Object.keys(f).length) await updateTask(env, i, f).run();
    return { task: await getTask(env, i) };
  },
  'DELETE /tasks/:id': async (env, req, b, i) => { await run(env, 'UPDATE tasks SET deleted_at = ? WHERE id = ?', stamp(), i); return { ok: true }; },
  'POST /tasks/:id/restore': async (env, req, b, i) => { await run(env, 'UPDATE tasks SET deleted_at = NULL WHERE id = ?', i); return { task: await getTask(env, i) }; },

  // ---------- skills ----------
  'GET /skills': async (env) => ({ skills: await listSkills(env) }),
  'POST /skills': async (env, req, b) => ({ skill: await saveSkill(env, b) }),
  'PUT /skills/:id': async (env, req, b, i) => ({ skill: await saveSkill(env, b, i) }),
  'DELETE /skills/:id': async (env, req, b, i) => { await run(env, 'DELETE FROM skills WHERE id = ?', i); return { ok: true }; },
  'POST /skills/:id/use': async (env, req, b, i) => { const s = await one(env, 'SELECT * FROM skills WHERE id = ?', i); if (!s) throw new Oops('That skill no longer exists.', 404); return useSkill(env, s, b.input); },

  // ---------- AI brain ----------
  'GET /brain': async (env) => {
    const b = await brainOf(env), keys = (await all(env, "SELECT key FROM settings WHERE key LIKE 'key_%'")).map((k) => k.key.slice(4)), month = new Date().toISOString().slice(0, 7);
    return { now: { id: b.id, model: b.model, url: b.ownUrl ? b.url : undefined, locked: b.needsKey && !b.key }, limit: Number(await get(env, 'daily_limit') || 200),
      choices: Object.entries(BRAINS).map(([i, x]) => ({ id: i, name: x.name, about: x.about, needsKey: x.needsKey, ownUrl: !!x.ownUrl, keyPage: x.keyPage, hasKey: keys.includes(i), models: x.models || null })),
      used: await one(env, 'SELECT IFNULL(SUM(calls),0) AS calls, IFNULL(SUM(tokens_in),0) AS tokens_in, IFNULL(SUM(tokens_out),0) AS tokens_out, IFNULL(SUM(CASE WHEN day = ? THEN calls END),0) AS today FROM usage WHERE day LIKE ?', new Date().toISOString().slice(0, 10), `${month}%`) };
  },
  'POST /brain/models': async (env, req, b) => models(await draftBrain(env, b)),
  'POST /brain/test': async (env, req, b) => { const d = await draftBrain(env, b); if (!d.model) throw new Oops('Choose a model first.'); return exam(env, d); },
  'PUT /brain': async (env, req, b) => {
    const d = await draftBrain(env, b);
    if (!d.model) throw new Oops('Choose a model first.');
    const jobs = [put(env, 'brain', { id: d.id, model: d.model, ...(d.ownUrl ? { url: d.url } : {}) }), put(env, 'brain_ok', '1')];
    if (b.key) jobs.push(put(env, `key_${d.id}`, await auth.lock(env, d.key)));
    await env.DB.batch(jobs);
    return { brain: { id: d.id, name: d.name, model: d.model } };
  },
  'DELETE /brain/key/:id': async (env, req, b, i) => { await run(env, 'DELETE FROM settings WHERE key = ?', `key_${i}`); return { ok: true }; },
  'PUT /limit': async (env, req, b) => { const n = Math.round(Number(b.limit)); if (!(n >= 10 && n <= 5000)) throw new Oops('Choose a number between 10 and 5000.'); await put(env, 'daily_limit', n).run(); return { limit: n }; },

  /** Exactly what the AI is told about you and your rules, so nothing is hidden from you. */
  'GET /instructions': async (env) => { const p = await profileOf(env); return { text: instructions({ profile: p, now: localNow(p.timezone), skills: await all(env, 'SELECT * FROM skills ORDER BY created_at'), plugins: [...await connect.connectionTools(env), ...await pluginsOn(env)] }) }; },

  // ---------- plugins ----------
  'GET /plugins': async (env) => { const on = (await pluginsOn(env)).map((p) => p.id); return { plugins: PLUGINS.map((p) => ({ id: p.id, name: p.name, about: p.about, on: on.includes(p.id) })) }; },
  'PUT /plugins/:id': async (env, req, b, i) => { if (!PLUGINS.some((p) => p.id === i)) throw new Oops('There is no such plugin.', 404); await put(env, 'plugins', { ...(await get(env, 'plugins', true)), [i]: !!b.on }).run(); return { ok: true }; },

  // ---------- security and data ----------
  'GET /devices': async (env, req, b, i, me) => ({ devices: await auth.devices(env, me) }),
  'POST /devices/logout-others': async (env, req, b, i, me) => { await auth.logoutOthers(env, me); return { ok: true }; },
  'GET /export': async (env) => {
    const out = { app: 'my-assistant', version: VERSION, made_at: stamp(), profile: await get(env, 'profile', true) };
    for (const t of TABLES) out[t] = await all(env, `SELECT * FROM ${t}`);
    return new Response(JSON.stringify(out, null, 1), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="my-assistant-${out.made_at.slice(0, 10)}.json"` } });
  },
  'POST /import': async (env, req, b) => {
    if (b.app !== 'my-assistant' || !b.profile) throw new Oops('This is not a backup of this app.');
    const jobs = [put(env, 'profile', cleanProfile(b.profile))];
    for (const t of TABLES) {
      const cols = (await all(env, `SELECT name FROM pragma_table_info('${t}')`)).map((c) => c.name), rows = Array.isArray(b[t]) ? b[t] : [];
      jobs.push(env.DB.prepare(`DELETE FROM ${t}`));
      for (let i = 0; i < rows.length; i += 400) jobs.push(env.DB.prepare(`INSERT INTO ${t} (${cols.join(',')}) SELECT ${cols.map((c) => `json_extract(value,'$.${c}')`).join(',')} FROM json_each(?)`).bind(JSON.stringify(rows.slice(i, i + 400))));
    }
    await env.DB.batch([...jobs, env.DB.prepare('DELETE FROM cards'), env.DB.prepare('DELETE FROM runs')]);
    return { ok: true };
  },
  'POST /erase': async (env, req, b) => {
    await auth.checkPassword(env, req, b.password);
    await connect.forgetHub(env).catch(() => {}); // logs out of mail and calendar as well
    await env.DB.batch([...[...TABLES, 'cards', 'runs', 'handled', 'events', 'usage', 'sessions'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)), env.DB.prepare("DELETE FROM settings WHERE key != 'schema'")]);
    return { ok: true };
  },
};

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (data, status = 200, extra) => new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } });

function find(table, method, path) {
  if (Object.hasOwn(table, `${method} ${path}`)) return [table[`${method} ${path}`]];
  const parts = path.split('/');
  for (const [k, fn] of Object.entries(table)) {
    const [m, p] = k.split(' '), want = p.split('/');
    if (m !== method || want.length !== parts.length || !p.includes(':')) continue;
    let arg;
    if (want.every((w, i) => (w.startsWith(':') ? ((arg = decodeURIComponent(parts[i])), true) : w === parts[i]))) return [fn, arg];
  }
  return [];
}

async function handle(req, env) {
  const url = new URL(req.url), path = url.pathname.replace(/^\/api/, '').replace(/\/$/, ''), write = !['GET', 'HEAD'].includes(req.method);
  await prepare(env);
  if (write) auth.sameSite(req);
  if (path === '/hello') return json({ version: VERSION, in: !!(await auth.session(env, req)), password: auth.passwordOk(env) });
  if (!auth.passwordOk(env)) throw new Oops('The password of this app is missing or shorter than 12 characters.', 503);
  const isJson = /application\/json/.test(req.headers.get('content-type') || ''), body = write && isJson ? await req.json().catch(() => { throw new Oops('The app sent something unreadable.'); }) : {};
  if (path === '/login' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': await auth.login(env, req, body.password) });
  const me = await auth.session(env, req);
  if (!me) throw new Oops('Please log in.', 401);
  if (path === '/logout' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': await auth.logout(env, req, me) });
  let [fn, arg] = find(routes, req.method, path);
  if (!fn) for (const p of await pluginsOn(env)) { [fn, arg] = find(p.routes || {}, req.method, path); if (fn) break; }
  if (!fn) throw new Oops('Not found. If this belongs to a plugin, switch it on in More, Plugins.', 404);
  const out = await fn(env, req, body || {}, arg, me);
  return out instanceof Response ? out : json(out);
}

export default {
  async fetch(req, env) {
    if (!new URL(req.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await handle(req, env); } catch (e) {
      if (e.status) return json({ error: e.message }, e.status);
      console.error('error', e.stack || e);
      return json({ error: 'Something went wrong. Try again.' }, 500);
    }
  },
  async scheduled(event, env, ctx) { 
    // 5 past: skills, reminders and cleaning up. 20, 35 and 50 past: one agent each, so every one has the whole server call for itself.
    const agents = new Date(event.scheduledTime).getUTCMinutes() >= 15;
    ctx.waitUntil(prepare(env).then(() => (agents ? selfrun.runAgents(env) : runDue(env))).then((n) => n && console.log(agents ? 'agent worked' : 'skills run', n)));
  },
};
