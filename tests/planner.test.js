// v.0.1.0 2026-12-29 | npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dow, planDays, toMin } from '../public/planner.js';

const hours = { days: [1, 2, 3, 4, 5], start: 540, end: 1080, lunch_start: 720, lunch_end: 780 };
const now = { day: '2026-03-02', min: 480 }; // Monday 08:00
const t = (id, x = {}) => ({ id, title: id, minutes: 60, priority: 'Medium', due: null, start: null, status: 'open', created_at: id, ...x });
const overlap = (d) => d.items.some((a, i) => d.items.slice(i + 1).some((b) => a.start < b.end && b.start < a.end));

test('days and times', () => { assert.equal(dow('2026-03-01'), 7); assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(toMin('24:00'), null); assert.equal(toMin('09:30'), 570); });
test('nothing overlaps, nothing in lunch, nothing outside hours or in the weekend', () => {
  const tasks = Array.from({ length: 30 }, (_, i) => t('t' + i, { minutes: 15 + (i % 5) * 45 }));
  const p = planDays({ tasks, events: [{ title: 'Call', day: '2026-03-03', start: 600, end: 660 }], hours, now });
  for (const d of p.days) { assert.ok(!overlap(d), d.day); for (const i of d.items.filter((x) => x.kind === 'task')) { assert.ok(i.start >= 540 && i.end <= 1080); assert.ok(d.work); } }
});
test('no minute gets lost', () => {
  const tasks = Array.from({ length: 40 }, (_, i) => t('t' + String(i).padStart(2, '0'), { minutes: 100 }));
  const p = planDays({ tasks, hours, now }), got = {};
  for (const d of p.days) for (const i of d.items) if (i.id) got[i.id] = (got[i.id] || 0) + i.end - i.start;
  for (const n of p.noRoom) got[n.id] = (got[n.id] || 0) + n.missing;
  for (const x of tasks) assert.equal(got[x.id], 100);
  assert.ok(p.noRoom.length > 0);
});
test('late and urgent first', () => {
  const p = planDays({ tasks: [t('later', { due: '2026-03-20' }), t('late', { due: '2026-02-27' }), t('today', { due: '2026-03-02' })], hours, now });
  assert.deepEqual(p.days[0].items.filter((i) => i.kind === 'task').map((i) => i.id), ['late', 'today', 'later']);
});
test('a fixed time stays, a clash is told', () => {
  const p = planDays({ tasks: [t('fix', { due: '2026-03-02', start: 600 }), t('a')], events: [{ title: 'Call', day: '2026-03-02', start: 630, end: 660 }], hours, now });
  assert.equal(p.days[0].items.find((i) => i.id === 'fix').start, 600); assert.equal(p.clashes.length, 1);
});
test('never in the past', () => { const p = planDays({ tasks: [t('a')], hours, now: { day: '2026-03-02', min: 901 } }); assert.ok(p.days[0].items.find((i) => i.id === 'a').start >= 915); });
test('after hours it goes to the next working day', () => { const p = planDays({ tasks: [t('a')], hours, now: { day: '2026-03-06', min: 1200 } }); assert.equal(p.days.find((d) => d.items.some((i) => i.id === 'a')).day, '2026-03-09'); });
