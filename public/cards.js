// v.0.1.0 2026-12-29 | Cards: what the assistant proposes. You save, change or skip. Nothing happens before that.
import { api, button, h, minutes, niceDay, show, toast } from './ui.js';
import { hhmm } from './planner.js';
import { areaColour } from './state.js';
import { taskBox } from './taskbox.js';

const today = () => new Date().toLocaleDateString('en-CA');
const whenText = (t) => [t.due && niceDay(t.due, today()), t.start != null && `at ${hhmm(t.start)}`].filter(Boolean).join(' ');
const NAMES = { title: 'Name', detail: 'Details', area: 'Area', priority: 'Priority', due: 'Day', start: 'Time', minutes: 'Time needed', status: 'Status' };
const value = (k, v) => (v == null ? 'none' : k === 'due' ? niceDay(v, today()) : k === 'start' ? hhmm(v) : k === 'minutes' ? minutes(v) : k === 'status' ? (v === 'done' ? 'Done' : 'Open again') : v);

export function cardList(cards, changed) {
  const box = h('div', { class: 'cards' }), draw = () => {
    const waiting = cards.filter((c) => c.state === 'waiting');
    show(box, waiting.length > 1 && h('div', { class: 'cards-head' }, h('span', null, `${waiting.length} waiting for your OK`), button(`Save all ${waiting.length}`, async () => { for (const c of waiting) Object.assign(c, (await api(`/cards/${c.id}/save`, {})).card); draw(); toast('All saved'); changed?.(); }, 'main small')), cards.map(one));
  };
  const act = async (c, what, edits) => { Object.assign(c, (await api(`/cards/${c.id}/${what}`, edits ? { edits } : {})).card); draw(); changed?.(); };
  const one = (c) => {
    const d = c.data, state = c.state;
    if (c.kind === 'draft') return h('article', { class: 'card draft' }, h('h3', null, d.title), h('div', { class: 'draft-text' }, d.text), h('div', { class: 'actions' }, button('Copy text', async () => { await navigator.clipboard.writeText(d.text); toast('Copied. You send it yourself.'); }, 'main small')));
    const [verb, title, body] = c.kind === 'add_task' ? ['New task', d.title, [d.detail && h('p', null, d.detail), h('p', { class: 'facts' }, [d.area, whenText(d) || 'No date', minutes(d.minutes), d.priority !== 'Medium' && `${d.priority} priority`].filter(Boolean).map((x) => h('span', null, x)))]]
      : c.kind === 'change_task' ? ['Change', d.title, h('p', { class: 'facts' }, Object.entries(d.change).map(([k, v]) => h('span', null, `${NAMES[k]}: ${value(k, v)}`)))]
        : c.kind === 'delete_task' ? ['Delete', d.title, null] : ['Remember', d.text, null];
    return h('article', { class: `card ${state}`, css: { '--area': areaColour(d.area) } }, h('h3', null, h('span', { class: 'verb' }, verb), ' ', title), state !== 'skipped' && body,
      state === 'waiting' ? h('div', { class: 'actions' }, button(c.kind === 'delete_task' ? 'Delete task' : 'Save', () => act(c, 'save'), 'main small'),
        c.kind === 'add_task' && button('Change', () => taskBox(d, null, (e) => act(c, 'save', e)), 'small'), button('Skip', () => act(c, 'skip'), 'plain small'))
        : h('div', { class: 'actions done' }, h('span', null, state === 'saved' ? 'Saved' : 'Skipped'), state === 'saved' && button('Undo', () => act(c, 'undo'), 'plain small')));
  };
  draw();
  return box;
}
