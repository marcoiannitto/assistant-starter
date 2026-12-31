// v.0.8.0 2026-12-31 | Cards: what the assistant proposes. You save, change or skip. Nothing happens before that.
import { api, button, dialog, field, h, minutes, niceDay, show, toast } from './ui.js';
import { hhmm } from './planner.js';
import { areaColour } from './state.js';
import { taskBox } from './taskbox.js';

const today = () => new Date().toLocaleDateString('en-CA');
const whenText = (t) => [t.due && niceDay(t.due, today()), t.start != null && `at ${hhmm(t.start)}`].filter(Boolean).join(' ');
const NAMES = { title: 'Name', detail: 'Details', area: 'Area', priority: 'Priority', due: 'Day', start: 'Time', minutes: 'Time needed', status: 'Status' };
const value = (k, v) => (v == null ? 'none' : k === 'due' ? niceDay(v, today()) : k === 'start' ? hhmm(v) : k === 'minutes' ? minutes(v) : k === 'status' ? (v === 'done' ? 'Done' : 'Open again') : v);

const DID = { find_tasks: 'read your tasks', see_plan: 'looked at your plan', add_tasks: 'prepared new tasks', change_tasks: 'prepared changes', write_draft: 'wrote a draft', remember: 'noted something to remember', open_skill: 'followed a skill', see_calendar: 'read your calendar', search_notes: 'searched your notes', add_event: 'prepared an event', find_events: 'looked in your calendar', move_event: 'prepared a new time', check_mail: 'looked at your mail', read_mail: 'read a mail' };
/** Says where a result comes from. `given` = the text you put in. */
export const did = (steps, given) => { const l = [given && `read your text (${given.trim().split(/\s+/).length} words)`, ...new Set((steps || []).map((s) => DID[s] || s))].filter(Boolean); return l.length ? h('p', { class: 'did' }, `It ${l.join(', ')}.`) : null; };

const LONG = 1800; // some mail programs cut a longer link
/** Opens WhatsApp or the mail program with the text already in it. You choose the person and press send. */
function openIn(name, link, short, text) {
  const long = link.length > LONG;
  return h('a', { class: 'btn small', href: long ? short : link, target: '_blank', rel: 'noopener noreferrer', onclick: () => { if (long) { navigator.clipboard.writeText(text).catch(() => {}); toast('The text is long, so it is copied. Paste it there.'); } } }, `Open in ${name}`);
}
function draftButtons(d) {
  const t = encodeURIComponent(d.text), s = encodeURIComponent(d.subject || d.title);
  const wa = openIn('WhatsApp', `https://wa.me/?text=${t}`, 'https://wa.me/', d.text), to = d.to ? encodeURIComponent(d.to).replace(/%40/g, '@') : '', mail = openIn('email', `mailto:${to}?subject=${s}&body=${encodeURIComponent(d.text.replace(/\r?\n/g, '\r\n'))}`, `mailto:${to}?subject=${s}`, d.text);
  const list = d.kind === 'email' ? [mail, wa] : [wa, mail]; if (!d.box) list[0].classList.add('main');
  return [...list, button('Copy text', async () => { await navigator.clipboard.writeText(d.text); toast('Copied. You send it yourself.'); }, 'plain small')];
}

const CAL = { googlecalendar: 'Google Calendar', outlook: 'Outlook' }, clockText = (e) => `${niceDay(e.day, today())}, ${hhmm(e.start)} to ${hhmm(e.end)}`;
/** Correct an event before it goes into the calendar. */
function eventBox(d, save) {
  const title = h('input', { value: d.title, maxlength: 200 }), day = h('input', { type: 'date', value: d.day }), start = h('input', { type: 'time', value: hhmm(d.start) }), mins = h('input', { type: 'number', min: 5, max: 1440, step: 5, value: d.end - d.start, inputmode: 'numeric' }), place = h('input', { value: d.place || '', maxlength: 200 });
  const box = dialog('Change the event', [field('Name', title), h('div', { class: 'row' }, field('Day', day), field('Start', start), field('Minutes', mins)), field('Place', place)], [button('Add to calendar', async () => { await save({ title: title.value, day: day.value, start: start.value, minutes: Number(mins.value), place: place.value }); box.close(); }, 'main')]);
}
const clashText = (d) => d.clash?.length > 0 && h('p', { class: 'doubt' }, `At the same time as: ${d.clash.join(', ')}`);

/** Correct a line before it goes into the list. */
function rowBox(d, save) {
  const f = Object.fromEntries(Object.entries(d.values).map(([k, v]) => [k, h('input', { value: v })]));
  const box = dialog(`Line for ${d.list}`, Object.entries(f).map(([k, i]) => field(k, i)), [button('Save', async () => { await save({ values: Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value])) }); box.close(); }, 'main')]);
}
export function cardList(cards, changed) {
  const box = h('div', { class: 'cards' }), draw = () => {
    const waiting = cards.filter((c) => c.state === 'waiting');
    show(box, waiting.length > 1 && h('div', { class: 'cards-head' }, h('span', null, `${waiting.length} waiting for your OK`), button(`Save all ${waiting.length}`, async () => { for (const c of waiting) Object.assign(c, (await api(`/cards/${c.id}/save`, {})).card); draw(); toast('All saved'); changed?.(); }, 'main small')), cards.map(one));
  };
  const act = async (c, what, edits) => { Object.assign(c, (await api(`/cards/${c.id}/${what}`, edits ? { edits } : {})).card); draw(); changed?.(); };
  const one = (c) => {
    const d = c.data, state = c.state;
    if (c.kind === 'draft') return h('article', { class: 'card draft' }, h('h3', null, d.title), d.to && h('p', { class: 'hint' }, `To: ${d.to}`), d.subject && h('p', { class: 'hint' }, `Subject: ${d.subject}`), h('div', { class: 'draft-text' }, d.text),
      state === 'saved' ? h('div', { class: 'actions done' }, h('span', null, d.practice ? 'Practice: your mailbox stays as it is' : 'Saved in your drafts. Open your mail and send it yourself.'), button('Undo', () => act(c, 'undo'), 'plain small'))
        : h('div', { class: 'actions' }, d.box && button('Save in my drafts', () => act(c, 'save'), 'main small'), draftButtons(d)));
    const [verb, title, body] = c.kind === 'add_task' ? ['New task', d.title, [d.detail && h('p', null, d.detail), h('p', { class: 'facts' }, [d.area, whenText(d) || 'No date', minutes(d.minutes), d.priority !== 'Medium' && `${d.priority} priority`].filter(Boolean).map((x) => h('span', null, x)))]]
      : c.kind === 'change_task' ? ['Change', d.title, h('p', { class: 'facts' }, Object.entries(d.change).map(([k, v]) => h('span', null, `${NAMES[k]}: ${value(k, v)}`)))]
        : c.kind === 'add_row' ? ['New line', d.list, h('dl', { class: 'facts-table' }, Object.entries(d.values).map(([k, v]) => [h('dt', null, k), h('dd', null, v || 'empty')]))]
        : c.kind === 'add_event' ? ['New event', d.title, [h('p', null, h('strong', null, clockText(d))), d.place && h('p', null, d.place), clashText(d), d.practice && h('p', { class: 'hint' }, 'Practice: nothing goes into your real calendar.')]]
        : c.kind === 'move_event' ? ['Move', d.title, [h('p', null, `From ${clockText(d.from)}`), h('p', null, h('strong', null, `To ${clockText(d)}`)), clashText(d)]]
        : c.kind === 'delete_task' ? ['Delete', d.title, null] : ['Remember', d.text, null];
    return h('article', { class: `card ${state}`, css: { '--area': areaColour(d.area) } }, h('h3', null, h('span', { class: 'verb' }, verb), ' ', title), state !== 'skipped' && body,
      state === 'waiting' ? h('div', { class: 'actions' }, button({ delete_task: 'Delete task', add_event: 'Add to calendar', move_event: 'Move it' }[c.kind] || 'Save', () => act(c, 'save'), 'main small'),
        c.kind === 'add_event' && button('Change', () => eventBox(d, (e) => act(c, 'save', e)), 'small'), c.kind === 'add_task' && button('Change', () => taskBox(d, null, (e) => act(c, 'save', e)), 'small'), c.kind === 'add_row' && button('Change', () => rowBox(d, (e) => act(c, 'save', e)), 'small'), button('Skip', () => act(c, 'skip'), 'plain small'))
        : h('div', { class: 'actions done' }, h('span', null, state !== 'saved' ? 'Skipped' : d.practice ? 'Practice: your calendar stays as it is' : c.kind === 'add_event' || c.kind === 'move_event' ? `In your ${CAL[d.service] || 'calendar'}` : 'Saved'), state === 'saved' && button('Undo', () => act(c, 'undo'), 'plain small')));
  };
  draw();
  return box;
}
