// v.0.1.0 2026-12-29 | The questions about you. Used in the setup and in More, About me.
import { field, h, select, times } from './ui.js';
import { dayPicker } from './skills.js';

export function profileParts(p) {
  const zones = Intl.supportedValuesOf?.('timeZone') || [], here = Intl.DateTimeFormat().resolvedOptions().timeZone, zone = p.timezone && p.timezone !== 'UTC' ? p.timezone : here || 'UTC';
  const f = {
    name: h('input', { value: p.name, maxlength: 60, autocomplete: 'given-name' }), role: h('input', { value: p.role, maxlength: 200, placeholder: 'Head of operations at a logistics company' }),
    about: h('textarea', { rows: 3, value: p.about, placeholder: 'My team, my clients, what I am responsible for' }), language: h('input', { value: p.language, maxlength: 40 }),
    timezone: select([...new Set([zone, ...zones])], zone), start: select(times(), p.start), end: select(times().slice(1).concat([[1440, '24:00']]), p.end), lunch_start: select([['', 'No lunch break'], ...times()], p.lunch_end > p.lunch_start ? p.lunch_start : ''), lunch_long: select([[30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1.5 hours']], p.lunch_end - p.lunch_start || 60),
    areas: h('input', { value: p.areas.join(', '), placeholder: 'Clients, Team, Finance, Personal' }), goals: h('textarea', { rows: 3, value: p.goals, placeholder: 'Close the two open contracts. Prepare the new team structure.' }),
    tone: h('input', { value: p.tone, maxlength: 200 }), rules: h('textarea', { rows: 4, value: p.rules, placeholder: 'Never plan anything after 17:00 on Friday.\nMy boss is Sarah: her requests are always high priority.' }),
  }, days = dayPicker(p.days);
  return {
    you: [field('Your first name', f.name), field('Your role', f.role), field('What should it know about your work?', f.about, 'No secrets, and no names of clients if your company does not allow it.'), field('Language it answers in', f.language)],
    day: [h('div', { class: 'field' }, h('span', { class: 'label' }, 'Working days'), days.box), h('div', { class: 'row' }, field('Start', f.start), field('End', f.end)), h('div', { class: 'row' }, field('Lunch', f.lunch_start), field('How long', f.lunch_long)), field('Time zone', f.timezone)],
    way: [field('Areas of your work and life', f.areas, 'Up to 8, with a comma in between. Every task belongs to one.'), field('What matters most in the next months?', f.goals), field('How should it sound?', f.tone), field('Your rules', f.rules, 'What it must always do, or never do. One per line.')],
    read: () => { const l = f.lunch_start.value === '' ? null : Number(f.lunch_start.value); return { name: f.name.value, role: f.role.value, about: f.about.value, language: f.language.value, timezone: f.timezone.value, days: days.value(), start: Number(f.start.value), end: Number(f.end.value), lunch_start: l ?? 720, lunch_end: l == null ? 720 : l + Number(f.lunch_long.value), areas: f.areas.value.split(','), goals: f.goals.value, tone: f.tone.value, rules: f.rules.value }; },
  };
}
