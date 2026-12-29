// v.0.1.0 2026-12-29 | npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readCalendar } from '../public/ics.js';

const cal = (...ev) => `BEGIN:VCALENDAR\r\n${ev.map((e) => `BEGIN:VEVENT\r\n${e.join('\r\n')}\r\nEND:VEVENT`).join('\r\n')}\r\nEND:VCALENDAR`;
const o = { from: '2026-03-02', to: '2026-03-15', tz: 'Asia/Singapore' };
const short = (l) => l.map((e) => `${e.day} ${e.start}-${e.end}`);

test('UTC to own zone', () => assert.deepEqual(short(readCalendar(cal(['UID:1', 'SUMMARY:Call\\, Anna', 'DTSTART:20260303T013000Z', 'DTEND:20260303T020000Z']), o)), ['2026-03-03 570-600']));
test('text and long lines', () => assert.equal(readCalendar(cal(['UID:1', 'SUMMARY:Call\\, An', ' na', 'DTSTART:20260303T013000Z', 'DURATION:PT30M']), o)[0].title, 'Call, Anna'));
test('weekly, one skipped, one moved', () => {
  const r = readCalendar(cal(
    ['UID:a', 'SUMMARY:Team', 'DTSTART;TZID=Asia/Singapore:20260105T100000', 'DTEND;TZID=Asia/Singapore:20260105T110000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH', 'EXDATE;TZID=Asia/Singapore:20260305T100000'],
    ['UID:a', 'SUMMARY:Team', 'RECURRENCE-ID;TZID=Asia/Singapore:20260309T100000', 'DTSTART;TZID=Asia/Singapore:20260310T140000', 'DTEND;TZID=Asia/Singapore:20260310T150000']), o);
  assert.deepEqual(short(r), ['2026-03-02 600-660', '2026-03-10 840-900', '2026-03-12 600-660']);
});
test('Outlook zone names, and clock change in Europe', () => {
  const r = readCalendar(cal(['UID:b', 'DTSTART;TZID="W. Europe Standard Time":20260325T090000', 'DTEND;TZID="W. Europe Standard Time":20260325T100000', 'RRULE:FREQ=WEEKLY;COUNT=2']), { from: '2026-03-20', to: '2026-04-05', tz: 'Asia/Singapore' });
  assert.deepEqual(short(r), ['2026-03-25 960-1020', '2026-04-01 900-960']);
});
test('last Friday of the month, until, count', () => {
  const m = readCalendar(cal(['UID:c', 'DTSTART:20260130T020000Z', 'DTEND:20260130T030000Z', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR']), { ...o, to: '2026-03-31' });
  assert.deepEqual(m.map((e) => e.day), ['2026-03-27']);
  assert.equal(readCalendar(cal(['UID:d', 'DTSTART:20260301T020000Z', 'DTEND:20260301T030000Z', 'RRULE:FREQ=DAILY;UNTIL=20260304T020000Z']), o).length, 3);
  assert.equal(readCalendar(cal(['UID:e', 'DTSTART:20260301T020000Z', 'DTEND:20260301T030000Z', 'RRULE:FREQ=DAILY;COUNT=3']), o).length, 2);
});
test('all day, cancelled, free, past midnight', () => {
  const r = readCalendar(cal(['UID:f', 'SUMMARY:Trip', 'DTSTART;VALUE=DATE:20260304', 'DTEND;VALUE=DATE:20260306'], ['UID:g', 'STATUS:CANCELLED', 'DTSTART:20260303T013000Z', 'DTEND:20260303T020000Z'], ['UID:h', 'TRANSP:TRANSPARENT', 'DTSTART:20260303T013000Z', 'DTEND:20260303T020000Z'], ['UID:i', 'DTSTART;TZID=Asia/Singapore:20260307T230000', 'DTEND;TZID=Asia/Singapore:20260308T010000']), o);
  assert.deepEqual(short(r), ['2026-03-04 0-1440', '2026-03-05 0-1440', '2026-03-07 1380-1440', '2026-03-08 0-60']);
});
