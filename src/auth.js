// v.0.1.0 2026-12-29 | One owner, one password. The password is a secret at Cloudflare, never in the code or the database.
import { all, get, one, Oops, run } from './db.js';

const COOKIE = 'assistant', DAY = 86400000, IDLE = 30 * DAY, WINDOW = 15 * 60000, TRIES = 5;
export const MIN_PASSWORD = 12;
const enc = new TextEncoder();
const hash = (s) => crypto.subtle.digest('SHA-256', enc.encode(s));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const passwordOk = (env) => String(env.APP_PASSWORD || '').length >= MIN_PASSWORD;

/** Only this fingerprint is stored. It contains the password, so a new password logs out every device. */
async function sessionId(env, token) {
  const key = await crypto.subtle.importKey('raw', await hash('session:' + env.APP_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(token)));
}
const tokenOf = (req) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
const ipOf = (req) => { const ip = req.headers.get('cf-connecting-ip') || 'local'; return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; };
const cookie = (req, value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;

function device(req) {
  const u = req.headers.get('user-agent') || '';
  const what = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Macintosh/.test(u) ? 'Mac' : 'Device';
  const by = /Edg\//.test(u) ? 'Edge' : /Chrome\/|CriOS/.test(u) ? 'Chrome' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Safari/.test(u) ? 'Safari' : '';
  return by ? `${what}, ${by}` : what;
}

export async function checkPassword(env, req, given) {
  const ip = ipOf(req), now = Date.now();
  const n = (await one(env, 'SELECT COUNT(*) AS n FROM login_fails WHERE ip = ? AND at > ?', ip, now - WINDOW)).n;
  if (n >= TRIES) throw new Oops('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  const [a, b] = await Promise.all([hash(String(given ?? '')), hash(env.APP_PASSWORD)]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  if (diff) {
    await env.DB.batch([env.DB.prepare('INSERT INTO login_fails (ip, at) VALUES (?, ?)').bind(ip, now), env.DB.prepare('DELETE FROM login_fails WHERE at < ?').bind(now - WINDOW)]);
    throw new Oops('Wrong password.', 403);
  }
}

export async function login(env, req, given) {
  await checkPassword(env, req, given);
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join(''), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE last_seen < ?').bind(now - IDLE),
    env.DB.prepare('INSERT INTO sessions (id, label, created_at, last_seen) VALUES (?, ?, ?, ?)').bind(await sessionId(env, token), device(req), now, now)]);
  return cookie(req, token, 365 * 86400);
}

/** The session id, or null when not logged in. */
export async function session(env, req) {
  const token = tokenOf(req);
  if (!token || !passwordOk(env)) return null;
  const id = await sessionId(env, token), now = Date.now();
  const s = await one(env, 'SELECT last_seen FROM sessions WHERE id = ?', id);
  if (!s || s.last_seen < now - IDLE) return null;
  if (s.last_seen < now - 600000) await run(env, 'UPDATE sessions SET last_seen = ? WHERE id = ?', now, id);
  return id;
}
/** A write from another website is refused. */
export function sameSite(req) {
  const o = req.headers.get('origin');
  if (o && o !== new URL(req.url).origin) throw new Oops('Blocked: this came from another website.', 403);
}
export async function logout(env, req, me) { await run(env, 'DELETE FROM sessions WHERE id = ?', me); return cookie(req, '', 0); }
export const devices = async (env, me) => (await all(env, 'SELECT id, label, last_seen FROM sessions ORDER BY last_seen DESC')).map((s) => ({ label: s.label, last_seen: s.last_seen, me: s.id === me }));
export const logoutOthers = (env, me) => run(env, 'DELETE FROM sessions WHERE id != ?', me);

// ---------- keys and private links: stored locked, opened only on the server ----------
const lockKey = async (env) => crypto.subtle.importKey('raw', await hash('lock:' + env.APP_PASSWORD), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function lock(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${b64(iv)}.${b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockKey(env), enc.encode(text)))}`;
}
export async function unlock(env, name) {
  const v = await get(env, name);
  if (!v) return null;
  const [iv, data] = v.split('.');
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await lockKey(env), unb64(data))); } catch { return null; } // password changed: must be entered again
}
