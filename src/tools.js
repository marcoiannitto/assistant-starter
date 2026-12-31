// v.0.8.0 2026-12-31 | What the assistant can do. A tool either READS (runs at once) or PROPOSES (makes a card and waits for you).
// New ability = one entry here, or a new file in src/plugins if people should be able to switch it off.
import { all, Oops } from './db.js';
import { newCard } from './cards.js';
import { cleanTask, getTask, line, planOf, planText } from './tasks.js';

const str = (description) => ({ type: 'string', description });
const TASK = {
  title: str('Short, starts with a verb, e.g. "Send the offer to Anna"'),
  detail: str('What to do in one or two sentences, with names and facts from the message'),
  area: str('One of the owner\'s areas'),
  priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
  due: str('The day it must be done, or takes place: YYYY-MM-DD. Leave out if none was given'),
  start: str('Only for something at a fixed time, like a meeting: HH:MM, 24 hours. Leave out for normal work'),
  minutes: { type: 'integer', description: 'Your estimate of the working time' },
};

// A card like "Prepare the items" helps nobody. The AI gets this back and has to do better or leave it out.
const VAGUE = /^(prepare|do|handle|check|review|complete|finish|discuss|follow up on)( the| these| those| some| a few| few)*( few| other| open| mentioned)* (items?|things?|stuff|tasks?|points?|topics?|actions?|it|this|that)( mentioned)?\W*$/i;
const UNSURE = /\b(unclear|not clear|unknown) (who|what|if|when|whether)\b/i;
function notVague(t) {
  if (VAGUE.test(String(t.title || '').trim()) || UNSURE.test(`${t.title} ${t.detail || ''}`)) throw new Oops('this is too vague for a task. Say exactly what to do, or leave it out and name it as an open point in your answer.');
  return t;
}

export const CORE = [
  { name: 'add_tasks', alone: 'add_tasks', description: 'Propose new tasks. The owner checks the cards and saves them.',
    input_schema: { type: 'object', properties: { tasks: { type: 'array', items: { type: 'object', properties: TASK, required: ['title', 'minutes'] } } }, required: ['tasks'] },
    async run(c, a) {
      const list = Array.isArray(a.tasks) ? a.tasks.slice(0, 20) : [];
      if (!list.length) throw new Oops('Give at least one task.');
      const cards = list.map((t, i) => { try { return newCard(c.ref, 'add_task', cleanTask(notVague(t), c.profile, true)); } catch (e) { throw new Oops(`Task ${i + 1}: ${e.message}`); } });
      c.cards.push(...cards);
      return `${cards.length} card(s) shown to the owner.`;
    } },
  { name: 'change_tasks', alone: 'change_tasks', description: 'Propose changes to existing tasks: new date, new priority, done, or delete. Look up the id with find_tasks first.',
    input_schema: { type: 'object', properties: { changes: { type: 'array', items: { type: 'object', properties: { id: str('The id between [ ]'), ...TASK, status: { type: 'string', enum: ['open', 'done'] }, delete: { type: 'boolean' } }, required: ['id'] } } }, required: ['changes'] },
    async run(c, a) {
      const list = Array.isArray(a.changes) ? a.changes.slice(0, 15) : [], cards = [];
      if (!list.length) throw new Oops('Give at least one change.');
      for (const { id, delete: gone, ...f } of list) {
        const old = await getTask(c.env, String(id || '').replace(/[[\]]/g, ''));
        if (gone) { cards.push(newCard(c.ref, 'delete_task', { id: old.id, title: old.title })); continue; }
        const change = cleanTask(f, c.profile, false);
        for (const k of Object.keys(change)) if (change[k] === old[k]) delete change[k];
        if (Object.keys(change).length) cards.push(newCard(c.ref, 'change_task', { id: old.id, title: old.title, change }));
      }
      if (!cards.length) return 'Those tasks are already like that. Nothing to change.';
      c.cards.push(...cards);
      return `${cards.length} card(s) shown to the owner.`;
    } },
  { name: 'find_tasks', description: 'Read the task list. Without a search word it gives all open tasks.',
    input_schema: { type: 'object', properties: { search: str('A word from the task'), done: { type: 'boolean', description: 'true = tasks finished in the last 30 days' } } },
    async run(c, a) {
      const s = `%${String(a.search || '').replace(/[%_]/g, '')}%`, since = new Date(Date.now() - 30 * 86400000).toISOString();
      const r = await all(c.env, `SELECT * FROM tasks WHERE deleted_at IS NULL AND (title LIKE ?1 OR IFNULL(detail, '') LIKE ?1) AND ${a.done ? "status = 'done' AND done_at > ?2" : "status = 'open' AND ?2 != ''"} ORDER BY due IS NULL, due LIMIT 80`, s, since);
      return r.length ? r.map((t) => line(t, c.profile.timezone)).join('\n') : 'No tasks found.';
    } },
  { name: 'see_plan', description: 'Read the plan: which task is planned when, meetings, free time, and what does not fit.',
    input_schema: { type: 'object', properties: { days: { type: 'integer', description: '1 = only today, at most 14' } } },
    async run(c, a) { return planText(await planOf(c.env, c.profile, Math.min(14, Math.max(1, Number(a.days) || 7)))); } },
  { name: 'write_draft', description: 'Write a text the owner can copy: an email, a message, an agenda, a summary. It is never sent.',
    input_schema: { type: 'object', properties: { title: str('What it is, e.g. "Email to Anna"'), text: str('The full text, ready to use. For an email: without the subject'), kind: { type: 'string', enum: ['email', 'message', 'other'], description: 'message = WhatsApp or chat' }, subject: str('Only for an email') }, required: ['title', 'text', 'kind'] },
    async run(c, a) {
      if (!a.text) throw new Oops('The draft is empty.');
      c.cards.push({ ...newCard(c.ref, 'draft', { title: String(a.title || 'Draft').slice(0, 120), text: String(a.text).slice(0, 12000), kind: ['email', 'message'].includes(a.kind) ? a.kind : 'other', subject: String(a.subject || '').slice(0, 200), ...(c.draftMore || {}) }), state: 'ready' });
      return 'The draft is shown. The owner sends it.';
    } },
  { name: 'remember', alone: 'remember', description: 'Propose to remember a lasting fact about the owner (a person, a preference, a habit). Not for tasks.',
    input_schema: { type: 'object', properties: { text: str('One short sentence') }, required: ['text'] },
    async run(c, a) { const text = String(a.text || '').trim().slice(0, 300); if (!text) throw new Oops('Nothing to remember.'); c.cards.push(newCard(c.ref, 'remember', { text })); return 'Shown to the owner to approve.'; } },
  { name: 'open_skill', description: 'Read the full steps of one of the owner\'s skills, then follow them.',
    input_schema: { type: 'object', properties: { name: str('Name of the skill') }, required: ['name'] },
    async run(c, a) { const s = c.skills.find((x) => x.name.toLowerCase() === String(a.name || '').toLowerCase()); if (!s) throw new Oops(`No skill with that name. There are: ${c.skills.map((x) => x.name).join(', ')}.`); return s.steps; } },
];
