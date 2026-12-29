// v.0.4.0 2026-12-29 | Reminders on your phone or computer. The message itself never travels: the reminder only wakes the app, which then asks its own server what to show.
import { get, Oops, put } from './db.js';
import { lock, unlock } from './auth.js';

const enc = new TextEncoder(), url64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, MAX = 6;

/** The app's own signature for reminders. Made once, stored locked. */
async function keys(env) {
  const saved = await unlock(env, 'push_key');
  if (saved) return JSON.parse(saved);
  const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  const k = { jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: url64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
  await env.DB.batch([put(env, 'push_key', await lock(env, JSON.stringify(k))), put(env, 'push_to', [])]);
  return k;
}
const targets = async (env) => (await get(env, 'push_to', true)) || [];

async function pass(k, endpoint, app) {
  const body = `${url64(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${url64(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: app })))}`;
  const key = await crypto.subtle.importKey('jwk', k.jwk, EC, false, ['sign']);
  return `${body}.${url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(body)))}`;
}
/** Shows a reminder on every device that asked for it. Never stops the work around it. */
export async function remind(env, title, text, page) {
  const to = await targets(env);
  if (!to.length) return 0;
  await put(env, 'nudge', { title, text, page }).run();
  const k = await keys(env), app = (await get(env, 'push_app')) || 'https://example.com', gone = [];
  let sent = 0;
  await Promise.all(to.map(async (endpoint) => {
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '14400', Urgency: 'normal', authorization: `vapid t=${await pass(k, endpoint, app)}, k=${k.pub}` }, signal: AbortSignal.timeout(10000) });
      if (r.status === 404 || r.status === 410) gone.push(endpoint); else if (r.ok) sent++; else console.error('push', r.status);
    } catch (e) { console.error('push', e.name); }
  }));
  if (gone.length) await put(env, 'push_to', to.filter((x) => !gone.includes(x))).run();
  return sent;
}
export const routes = {
  'GET /push': async (env) => ({ key: (await keys(env)).pub, devices: (await targets(env)).length }),
  'POST /push': async (env, req, b) => {
    const e = String(b.endpoint || '');
    if (!URL.canParse(e) || new URL(e).protocol !== 'https:' || e.length > 1000) throw new Oops('This browser cannot receive reminders.');
    await keys(env);
    await env.DB.batch([put(env, 'push_to', [e, ...(await targets(env)).filter((x) => x !== e)].slice(0, MAX)), put(env, 'push_app', new URL(req.url).origin)]);
    return { ok: true };
  },
  'POST /push/off': async (env, req, b) => { await put(env, 'push_to', (await targets(env)).filter((x) => x !== b.endpoint)).run(); return { ok: true }; },
  'POST /push/test': async (env) => { const n = await remind(env, 'It works', 'This is how your assistant reminds you.', 'today'); if (!n) throw new Oops('The reminder could not be sent. Switch it off and on again.', 502); return { sent: n }; },
  'GET /nudge': async (env) => (await get(env, 'nudge', true)) || { title: 'Your assistant', text: 'There is something for you.', page: 'today' },
};
