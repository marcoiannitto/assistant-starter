// v.0.5.0 2026-12-29 | Today: your day on one sheet, and what the assistant prepared for you.
import { api, button, guard, h, lines, mic, minutes, niceDay, show, toast } from './ui.js';
import { addDays, hhmm, planDays } from './planner.js';
import { areaColour, go, on, S } from './state.js';
import { cardList, did } from './cards.js';
import { finish, taskBox } from './taskbox.js';
import { readCalendar } from './ics.js';

const PX = 1.4; // height of one minute
let chosen = 0;

/** Reads the connected calendars on this device and hands the next weeks to the server. */
export async function syncCalendars(force) {
  if (!on('calendar')) return false;
  const { links, read_at } = await api('/calendar');
  if (!links.length || (!force && read_at && Date.now() - Date.parse(read_at) < 15 * 60000)) return false;
  const tz = S.profile.timezone, day = new Date().toLocaleDateString('en-CA', { timeZone: tz }), events = [];
  for (let i = 0; i < links.length; i++) events.push(...readCalendar(await api(`/calendar/file/${i}`), { from: addDays(day, -1), to: addDays(day, 28), tz }));
  await api('/calendar/events', { events }, 'PUT');
  return true;
}

function sheet(d, now, isToday, tasks, redraw) {
  const p = S.profile, first = Math.min(p.start, ...d.items.map((i) => i.start), isToday ? Math.min(now.min, p.start) : 1440), last = Math.max(p.end, ...d.items.map((i) => i.end));
  const from = Math.floor(Math.max(0, first < p.start - 180 && !d.items.some((i) => i.start < p.start) ? p.start : first) / 60) * 60, to = Math.min(1440, Math.ceil(last / 60) * 60), lanes = [];
  const items = d.items.map((i) => { let l = lanes.findIndex((end) => end <= i.start); if (l < 0) l = lanes.push(0) - 1; lanes[l] = i.end; return { ...i, lane: l }; });
  const wide = (i) => (items.some((x) => x !== i && x.start < i.end && i.start < x.end) ? Math.max(2, lanes.length) : 1);
  return h('div', { class: 'sheet', css: { height: `${(to - from) * PX + 12}px` } },
    Array.from({ length: (to - from) / 60 + 1 }, (_, i) => h('div', { class: 'hour', css: { top: `${i * 60 * PX}px` } }, i < (to - from) / 60 && h('span', null, hhmm(from + i * 60)))),
    h('ol', { class: 'slots' }, items.map((i) => {
      const n = wide(i), height = Math.max(22, (i.end - i.start) * PX - 3), t = i.id && tasks[i.id];
      return h('li', { class: `slot ${i.kind}${i.late ? ' late' : ''}${height < 40 ? ' tiny' : ''}`, css: { top: `${(i.start - from) * PX}px`, height: `${height}px`, left: `${(i.lane % n) * 100 / n}%`, width: `calc(${100 / n}% - 4px)`, '--area': i.kind === 'event' ? '#0f2c45' : areaColour(i.area) } },
        t && h('button', { type: 'button', class: 'tick', 'aria-label': `Mark done: ${i.title}`, onclick: () => guard(() => finish(t, redraw)) }),
        h(t ? 'button' : 'div', { class: 'slot-text', ...(t ? { type: 'button', onclick: () => taskBox(t, redraw) } : {}) }, h('strong', null, i.title), i.kind !== 'lunch' && h('span', null, `${hhmm(i.start)} to ${hhmm(i.end)}${i.parts ? `, part ${i.part} of ${i.parts}` : ''}${i.late ? ', after its deadline' : ''}`)));
    })),
    isToday && now.min >= from && now.min <= to && h('div', { class: 'now', css: { top: `${(now.min - from) * PX}px` } }, h('span', null, hhmm(now.min))));
}

/** The one question of the evening. */
function eveningBox(redraw) {
  const box = h('textarea', { rows: 3, placeholder: 'Call the supplier, finish the offer by Thursday', 'aria-label': 'Anything new for tomorrow' });
  return h('div', { class: 'prepared evening' }, h('h2', null, 'Anything new for tomorrow?'), h('p', { class: 'hint' }, 'What you did not finish today moves to your next free time by itself.'), box,
    h('div', { class: 'actions' }, button('Add to my list', async (b) => { if (!box.value.trim()) { box.focus(); return; } b.textContent = 'Working on it'; try { await api('/evening', { text: box.value }); redraw(); } finally { b.textContent = 'Add to my list'; } }, 'main'), on('voice') && mic(box), button('Nothing new', async () => { await api('/evening', { text: '' }); toast('Good. Enjoy your evening.'); redraw(); }, 'plain')));
}

export async function today(root) {
  const redraw = () => guard(() => today(root)), r = await api('/today');
  Object.assign(r, planDays({ ...r, hours: S.profile }));
  const tasks = Object.fromEntries(r.tasks.map((t) => [t.id, t])), d = r.days[chosen] || r.days[0], work = d.items.filter((i) => i.kind !== 'lunch');
  const s = r.steps, steps = [['Tell it who you are', true, 'more/me'], ['Choose and test the AI brain', s.brain > 0, 'more/brain'], ['Turn a message into tasks', s.chats > 0 && s.tasks > 0, 'chat'], ['Connect your email and calendar', r.linked.length > 0, 'more/connect'], ['Use a skill on a real meeting or email', s.ran > 0, 'agents'], ['Build an agent for your own job', s.own > 0, 'agents/new']];
  const all = r.events.filter((e) => e.all_day && e.day === d.day);
  show(root,
    h('header', { class: 'page-head' }, h('div', null, h('h1', null, new Date(`${d.day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })),
      h('p', null, work.length ? `${work.length} ${work.length === 1 ? 'thing' : 'things'} planned, ${d.free ? `${minutes(d.free)} free` : 'no free time left'}.` : d.work ? 'Nothing planned yet. Tell your assistant what is on your mind.' : 'No working day.')), button('Add task', () => taskBox({ due: d.day }, redraw), 'main')),
    h('div', { class: 'two' },
      h('section', { class: 'day' },
        h('div', { class: 'days', role: 'group', 'aria-label': 'Choose a day' }, r.days.map((x, i) => h('button', { type: 'button', 'aria-pressed': String(i === chosen), onclick: () => { chosen = i; redraw(); } }, i === 0 ? 'Today' : new Date(`${x.day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric' })))),
        all.map((e) => h('p', { class: 'allday' }, `All day: ${e.title}`)),
        sheet(d, r.now, d.day === r.now.day, tasks, redraw)),
      h('section', { class: 'side' },
        steps.some((x) => !x[1]) && !localStorage.getItem('hide-steps') && h('div', { class: 'steps' }, h('h2', null, 'Build your assistant'), h('ol', null, steps.map(([t, ok, page], n) => h('li', { class: ok ? 'ok' : '', 'data-n': n + 1 }, ok ? h('span', null, t) : h('button', { type: 'button', class: 'link', onclick: () => go(page) }, t)))), h('button', { type: 'button', class: 'plain small', onclick: () => { localStorage.setItem('hide-steps', '1'); redraw(); } }, 'Hide this list')),
        r.evening.due && eveningBox(redraw),
        r.problem && h('div', { class: 'warn' }, h('p', null, r.problem), button('OK', async () => { await api('/problem', {}, 'DELETE'); redraw(); }, 'small')),
        r.runs.map((x) => h('div', { class: 'prepared' }, h('h2', null, x.name), h('p', { class: 'hint' }, { asking: 'Your agent waits for your yes.', running: 'Your agent is not finished yet.', stopped: 'Your agent stopped. Look at why.', done: 'Your agent is finished. Check the result.' }[x.state]), button('Open', () => go(`agents/run-${x.id}`), x.state === 'asking' ? 'main small' : 'small'))),
        r.prepared.map((x) => h('div', { class: 'prepared' }, h('h2', null, x.title), h('p', { class: 'hint' }, `Prepared ${new Date(x.created_at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`), lines(x.text), cardList(x.cards, null), did(x.steps), button('Done with this', async () => { await api(`/prepared/${x.id}/done`, {}); redraw(); }, 'small'))),
        r.clashes.length > 0 && h('div', { class: 'warn' }, h('h2', null, 'At the same time'), r.clashes.map((c) => h('p', null, `${niceDay(c.day, r.now.day)}: ${c.a} and ${c.b}`))),
        r.noRoom.length > 0 && h('div', { class: 'warn' }, h('h2', null, 'Does not fit in 7 days'), h('ul', null, r.noRoom.slice(0, 8).map((n) => h('li', null, h('button', { type: 'button', class: 'link', onclick: () => taskBox(tasks[n.id], redraw) }, n.title), ` needs ${minutes(n.missing)} more`)))),
        r.done.length > 0 && h('details', null, h('summary', null, `${r.done.length} finished`), h('ul', null, r.done.map((t) => h('li', null, t.title)))),
        !r.prepared.length && !r.runs.length && steps.every((x) => x[1]) && !r.noRoom.length && h('p', { class: 'quiet' }, 'Nothing is waiting for you.'))));
  if (r.linked.length) api('/connect/sync', {}).then((x) => x.synced && location.hash === '#/today' && redraw()).catch((e) => toast(e.message));
  syncCalendars().then((x) => x && location.hash === '#/today' && redraw()).catch((e) => toast(e.message));
}
