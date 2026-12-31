// v.0.8.0 2026-12-31 | Cards: what the assistant proposes. Nothing changes until a card is saved. This is the lock, and it is in the code, not in the instructions to the AI.
import { all, get, id, one, Oops, put, run, stamp } from './db.js';
import { cleanTask, getTask, insertTask, updateTask } from './tasks.js';
import { cleanProfile, profileOf } from './profile.js';
import { cleanEvent, clash } from './events.js';
import { createDraft, createEvent, moveEvent, removeDraft, removeEvent } from './write.js';

/** A new event shows in the app at once, not only after the next look at the calendar. */
const eventRow = (env, e, source, ref) => env.DB.prepare('INSERT INTO events (title, day, start_min, end_min, all_day, place, source, ref) VALUES (?,?,?,?,0,?,?,?)').bind(e.title, e.day, e.start, e.end, e.place || null, source, ref);

export const newCard = (ref, kind, data) => ({ id: id(), ref, kind, data, state: 'waiting' });
export const insertCard = (env, c) => env.DB.prepare('INSERT INTO cards (id, ref, kind, data, state, created_at) VALUES (?,?,?,?,?,?)').bind(c.id, c.ref, c.kind, JSON.stringify(c.data), c.state, stamp());
const read = (r) => r && { id: r.id, ref: r.ref, kind: r.kind, state: r.state, data: JSON.parse(r.data), prior: r.prior ? JSON.parse(r.prior) : null };
export const cardsOf = async (env, refs) => (refs.length ? (await all(env, `SELECT * FROM cards WHERE ref IN (${refs.map(() => '?').join(',')}) ORDER BY created_at, rowid`, ...refs)).map(read) : []);

/** Save one card. `edits` = what the owner changed on the card first. */
export async function saveCard(env, cardId, edits) {
  const c = read(await one(env, 'SELECT * FROM cards WHERE id = ?', cardId));
  if (!c) throw new Oops('That card no longer exists.', 404);
  if (c.state !== 'waiting' && !(c.kind === 'draft' && c.state === 'ready')) return c; // pressed twice
  const profile = await profileOf(env), jobs = [];
  let prior = null;
  if (c.kind === 'add_task') {
    const t = cleanTask({ ...c.data, ...(edits || {}) }, profile, true);
    prior = { id: id() }; c.data = { ...c.data, ...t };
    jobs.push(insertTask(env, { ...t, id: prior.id }));
  } else if (c.kind === 'change_task') {
    const old = await getTask(env, c.data.id), f = cleanTask(c.data.change, profile, false);
    prior = Object.fromEntries(Object.keys(f).map((k) => [k, old[k]]));
    jobs.push(updateTask(env, old.id, f));
  } else if (c.kind === 'delete_task') {
    await getTask(env, c.data.id);
    jobs.push(env.DB.prepare('UPDATE tasks SET deleted_at = ? WHERE id = ?').bind(stamp(), c.data.id));
  } else if (c.kind === 'remember') {
    prior = { memory: profile.memory };
    jobs.push(put(env, 'profile', cleanProfile({ memory: [...profile.memory, String(edits?.text ?? c.data.text)] }, profile)));
  } else if (c.kind === 'add_row') {
    // Only the columns the card already has. The owner may correct the values.
    const values = Object.fromEntries(Object.entries(c.data.values).map(([k, v]) => [k, String(edits?.values && Object.hasOwn(edits.values, k) ? edits.values[k] ?? '' : v).trim().slice(0, 500)]));
    prior = { id: id() }; c.data = { ...c.data, values };
    jobs.push(env.DB.prepare('INSERT INTO list_rows (id, list, data, created_at) VALUES (?,?,?,?)').bind(prior.id, c.data.list, JSON.stringify(values), stamp()));
  } else if (c.kind === 'add_event') {
    const e = cleanEvent({ ...c.data, minutes: c.data.end - c.data.start, ...(edits || {}) }, profile.timezone);
    c.data = { ...c.data, ...e, clash: edits ? await clash(env, e) : c.data.clash, service: edits?.service || c.data.service };
    // Practice shows everything, but your real calendar stays as it is.
    if (!c.data.practice) { prior = await createEvent(env, c.id, c.data, profile.timezone); c.data.service = prior.service; jobs.push(eventRow(env, e, prior.service, prior.ref)); }
  } else if (c.kind === 'move_event') {
    await moveEvent(env, c.data, profile.timezone); prior = c.data.from;
    jobs.push(env.DB.prepare('UPDATE events SET day = ?, start_min = ?, end_min = ? WHERE ref = ?').bind(c.data.day, c.data.start, c.data.end, c.data.ref));
  } else if (c.kind === 'draft') {
    if (!c.data.box) throw new Oops('This agent may not use your mailbox. Allow it in its workflow, in the block that writes the email.', 409);
    if (!c.data.practice) prior = await createDraft(env, c.data);
  } else throw new Oops('Unknown card.');
  jobs.push(env.DB.prepare("UPDATE cards SET state = 'saved', data = ?, prior = ? WHERE id = ? AND state IN ('waiting', 'ready')").bind(JSON.stringify(c.data), prior ? JSON.stringify(prior) : null, c.id));
  await env.DB.batch(jobs);
  return { ...c, state: 'saved', prior };
}
export async function skipCard(env, cardId) { await run(env, "UPDATE cards SET state = 'skipped' WHERE id = ? AND state = 'waiting'", cardId); return read(await one(env, 'SELECT * FROM cards WHERE id = ?', cardId)); }

export async function undoCard(env, cardId) {
  const c = read(await one(env, 'SELECT * FROM cards WHERE id = ?', cardId));
  if (!c || c.state !== 'saved') throw new Oops('There is nothing to undo here.');
  const jobs = [];
  if (c.kind === 'add_task') jobs.push(env.DB.prepare('UPDATE tasks SET deleted_at = ? WHERE id = ?').bind(stamp(), c.prior.id));
  if (c.kind === 'change_task') jobs.push(updateTask(env, c.data.id, c.prior));
  if (c.kind === 'delete_task') jobs.push(env.DB.prepare('UPDATE tasks SET deleted_at = NULL WHERE id = ?').bind(c.data.id));
  if (c.kind === 'add_row') jobs.push(env.DB.prepare('UPDATE list_rows SET deleted_at = ? WHERE id = ?').bind(stamp(), c.prior.id));
  if (c.kind === 'remember') { const p = await get(env, 'profile', true); jobs.push(put(env, 'profile', { ...p, memory: c.prior.memory })); }
  if (c.kind === 'add_event') {
    if (c.prior) { await removeEvent(env, c.prior); jobs.push(env.DB.prepare('DELETE FROM events WHERE ref = ?').bind(c.prior.ref)); }
    c.data.tries = (c.data.tries || 0) + 1;
  }
  if (c.kind === 'move_event') { await moveEvent(env, { ...c.data, ...c.prior }, (await profileOf(env)).timezone); jobs.push(env.DB.prepare('UPDATE events SET day = ?, start_min = ?, end_min = ? WHERE ref = ?').bind(c.prior.day, c.prior.start, c.prior.end, c.data.ref)); }
  if (c.kind === 'draft' && c.prior) await removeDraft(env, c.prior);
  const state = c.kind === 'draft' ? 'ready' : 'waiting';
  jobs.push(env.DB.prepare('UPDATE cards SET state = ?, data = ?, prior = NULL WHERE id = ?').bind(state, JSON.stringify(c.data), c.id));
  await env.DB.batch(jobs);
  return { ...c, state, prior: null };
}
