// v.0.8.0 2026-12-31 | The database. Tables are made by the app itself at first start, so installing needs no extra step.
// New table or column = add ONE new line at the end of STEPS. Never change or remove an old line: copies in use have already run it.
const STEPS = [
  `CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, detail TEXT, area TEXT, priority TEXT NOT NULL DEFAULT 'Medium',
     due TEXT, start INTEGER, minutes INTEGER NOT NULL DEFAULT 30, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, done_at TEXT, deleted_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS tasks_open ON tasks (status, deleted_at, due)`,
  `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, text TEXT NOT NULL, steps TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, ref TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, prior TEXT, state TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS cards_ref ON cards (ref)`,
  `CREATE TABLE IF NOT EXISTS prepared (id TEXT PRIMARY KEY, skill_id TEXT, title TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, name TEXT NOT NULL, about TEXT NOT NULL, steps TEXT NOT NULL, days TEXT NOT NULL DEFAULT '', hour INTEGER, last_run TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, day TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, title TEXT NOT NULL, day TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL, all_day INTEGER NOT NULL DEFAULT 0, place TEXT)`,
  `CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0, tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, label TEXT NOT NULL, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS login_fails (ip TEXT NOT NULL, at INTEGER NOT NULL)`,
  // v.0.2.0: what the owner gives a skill, and what the assistant did for a result
  `ALTER TABLE skills ADD COLUMN ask TEXT`,
  `ALTER TABLE prepared ADD COLUMN steps TEXT`,
  // v.0.4.0: where a meeting comes from (empty = calendar by link)
  `ALTER TABLE events ADD COLUMN source TEXT`,
  // v.0.5.0: agents (a workflow each), one run of an agent, and the lists they fill
  `CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, name TEXT NOT NULL, about TEXT, flow TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, name TEXT NOT NULL, flow TEXT NOT NULL, input TEXT NOT NULL, at INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL, results TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS list_rows (id TEXT PRIMARY KEY, list TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS list_rows_list ON list_rows (list, deleted_at)`,
  // v.0.6.0: agents that start by themselves (state 'on' = working, last_run = day), and who they already wrote about
  `ALTER TABLE agents ADD COLUMN state TEXT`,
  `ALTER TABLE agents ADD COLUMN last_run TEXT`,
  `CREATE TABLE IF NOT EXISTS handled (agent_id TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS handled_agent ON handled (agent_id, at)`,
  // v.0.8.0: the key of a meeting in Google or Outlook, and if other people are in it
  `ALTER TABLE events ADD COLUMN ref TEXT`,
  `ALTER TABLE events ADD COLUMN shared INTEGER NOT NULL DEFAULT 0`,
];

const ready = new WeakSet(); // databases checked since this server woke up
export async function prepare(env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
  const at = Number(await get(env, 'schema') || 0);
  if (at < STEPS.length) {
    await env.DB.batch([...STEPS.slice(at).map((s) => env.DB.prepare(s)), put(env, 'schema', STEPS.length)]);
  }
  ready.add(env.DB);
}

export const id = () => crypto.randomUUID();
export const stamp = () => new Date().toISOString();
export const all = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;
export const one = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
export const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).run();

export async function get(env, key, json = false) {
  const r = await one(env, 'SELECT value FROM settings WHERE key = ?', key);
  if (!r) return null;
  return json ? JSON.parse(r.value) : r.value;
}
/** Gives the statement, so several can go in one batch. Add .run() to save at once. */
export const put = (env, key, value) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2')
  .bind(key, typeof value === 'string' ? value : JSON.stringify(value));

export class Oops extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
