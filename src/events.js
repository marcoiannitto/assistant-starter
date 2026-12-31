// v.0.8.0 2026-12-31 | Events for your calendar. The tools here only make a card. The event is written when you approve the card, by src/write.js.
import { all, one, Oops } from './db.js';
import { newCard } from './cards.js';
import { hhmm, localNow, toMin } from './clock.js';

const str = (description) => ({ type: 'string', description });
export const EVENT = { title: str('Short name, e.g. "Lunch with Tom"'), day: str('YYYY-MM-DD, from the list of days'), start: str('HH:MM, 24 hours'), minutes: { type: 'integer', description: 'How long. 60 when nobody said it' }, place: str('Only if it is named') };

/** Only a real day and time can go into a calendar. Never guess for the owner. */
export function cleanEvent(x, tz, old = {}) {
  const title = String(x.title ?? old.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), day = String(x.day ?? old.day ?? ''), raw = x.start ?? old.start;
  if (!title) throw new Oops('The event needs a name.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) throw new Oops('The event needs a day like 2027-01-15. If no day was named, make no event and say so.');
  const start = typeof raw === 'number' ? raw : toMin(String(raw ?? ''));
  if (!Number.isInteger(start) || start < 0 || start > 1439) throw new Oops('The event needs a time like 14:30. If no time was named, make no event and say so.');
  const now = localNow(tz);
  if (day < now.day || (day === now.day && start < now.min)) throw new Oops('That moment is already over. Look at the list of days again.');
  const minutes = Math.round(Number(x.minutes ?? (old.end ? old.end - old.start : 60))) || 60;
  if (minutes < 5 || start + minutes > 1440) throw new Oops('An event takes at least 5 minutes and ends before midnight.');
  return { title, day, start, end: start + minutes, place: String(x.place ?? old.place ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) };
}
/** What is already in the calendar at that time. */
export const clash = async (env, e, not = '') => (await all(env, 'SELECT title FROM events WHERE day = ? AND all_day = 0 AND start_min < ? AND end_min > ? AND IFNULL(ref, \'\') != ? LIMIT 3', e.day, e.end, e.start, not)).map((r) => r.title);

/** Makes the card for a new event. `more` = facts from the app itself, for example that it is only practice. */
export async function eventCard(c, x, more = {}) {
  const e = cleanEvent(x, c.profile.timezone);
  return newCard(c.ref, 'add_event', { ...e, clash: await clash(c.env, e), ...more });
}
export const addEvent = { name: 'add_event', description: 'Propose one event for the calendar. The owner approves it on a card.', input_schema: { type: 'object', properties: EVENT, required: ['title', 'day', 'start'] },
  async run(c, a) { if (c.cards.filter((k) => k.kind === 'add_event').length >= 10) throw new Oops('That are enough events for one time.'); const card = await eventCard(c, a); c.cards.push(card); return `A card is shown to the owner: ${card.data.title}, ${card.data.day} ${hhmm(card.data.start)}.${card.data.clash.length ? ` It overlaps with: ${card.data.clash.join(', ')}. Tell the owner.` : ''}`; } };

export const eventTools = [addEvent,
  { name: 'find_events', outside: true, description: 'Look up events in the calendar of the next two weeks, with their id.', input_schema: { type: 'object', properties: { search: str('A word from the name') } },
    async run(c, a) {
      const l = await all(c.env, "SELECT id, title, day, start_min, end_min, shared FROM events WHERE ref IS NOT NULL AND all_day = 0 AND day >= ? AND title LIKE ? ORDER BY day, start_min LIMIT 40", localNow(c.profile.timezone).day, `%${String(a.search || '').replace(/[%_]/g, '')}%`);
      return l.length ? l.map((e) => `[${e.id}] ${e.day} ${hhmm(e.start_min)} to ${hhmm(e.end_min)} | ${e.title}${e.shared ? ' | with other people' : ''}`).join('\n') : 'No events found in the next two weeks.';
    } },
  { name: 'move_event', description: 'Propose another day or time for an event. Only for events without other people.', input_schema: { type: 'object', properties: { id: str('The id between [ ] from find_events'), day: EVENT.day, start: EVENT.start, minutes: { type: 'integer', description: 'Only if the length changes' } }, required: ['id'] },
    async run(c, a) {
      const e = await one(c.env, 'SELECT * FROM events WHERE id = ? AND ref IS NOT NULL', Number(String(a.id || '').replace(/\D/g, '')));
      if (!e) throw new Oops('No event with that id. Use find_events first.');
      if (e.all_day || (await one(c.env, 'SELECT COUNT(*) AS n FROM events WHERE ref = ?', e.ref)).n > 1) throw new Oops('An event of a whole day or more cannot be moved here. The owner does this in the calendar.');
      if (e.shared) throw new Oops('Other people are in this event. Moving it would not tell them, so the owner does this in the calendar. Offer a draft for the message to them.');
      const from = { title: e.title, day: e.day, start: e.start_min, end: e.end_min, place: e.place || '' }, to = cleanEvent({ day: a.day, start: a.start, minutes: a.minutes }, c.profile.timezone, from);
      if (to.day === from.day && to.start === from.start && to.end === from.end) return 'It is already at that time.';
      c.cards.push(newCard(c.ref, 'move_event', { ...to, from, ref: e.ref, service: e.source, clash: await clash(c.env, to, e.ref) }));
      return 'A card is shown to the owner.';
    } },
];
