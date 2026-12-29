// v.0.1.0 2026-12-29 | For the tests: a database in memory that behaves like Cloudflare D1, and a browser that remembers its login.
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    exec: () => { const s = db.prepare(sql); if (/^\s*(SELECT|WITH)/i.test(sql)) return { results: s.all(...args).map((r) => ({ ...r })) }; s.run(...args); return { results: [] }; },
    async all() { return this.exec(); }, async first() { return this.exec().results[0] ?? null; }, async run() { return this.exec(); },
  });
  return { prepare: (sql) => stmt(sql), async batch(list) { db.exec('BEGIN'); try { const r = list.map((s) => s.exec()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
export function client(extra = {}) {
  const env = { DB: d1(), APP_PASSWORD: 'four random words here', ASSETS: { fetch: async () => new Response('page') }, ...extra };
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const r = await worker.fetch(new Request('https://me.example' + path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }), env);
    const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0];
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data };
  };
  return { env, call, get: (p) => call('GET', '/api' + p), post: (p, b = {}) => call('POST', '/api' + p, b), put: (p, b) => call('PUT', '/api' + p, b), patch: (p, b) => call('PATCH', '/api' + p, b), del: (p) => call('DELETE', '/api' + p, {}) };
}
export const ME = { name: 'Sam', role: 'Operations', areas: ['Work', 'Personal'], timezone: 'Asia/Singapore', days: [1, 2, 3, 4, 5, 6, 7], start: 540, end: 1080, lunch_start: 720, lunch_end: 780 };
/** An AI that answers from a list, in the built-in (Cloudflare) dialect. */
export const script = (...answers) => { const seen = []; return { seen, AI: { run: async (model, input) => { seen.push(structuredClone(input)); const a = answers.shift() ?? { response: 'OK' }; return typeof a === 'function' ? a(input) : a; } } }; };
export const use = (name, args) => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c' + Math.random(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
export const say = (t) => ({ choices: [{ message: { role: 'assistant', content: t } }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
