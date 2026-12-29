// v.0.1.0 2026-12-29 | Chat: say what is on your mind, check the cards, save.
import { api, button, guard, h, lines, mic, show, confirmBox } from './ui.js';
import { on, S } from './state.js';
import { cardList } from './cards.js';

const DID = { find_tasks: 'read your tasks', see_plan: 'looked at your plan', add_tasks: 'prepared new tasks', change_tasks: 'prepared changes', write_draft: 'wrote a draft', remember: 'noted something to remember', open_skill: 'followed a skill', see_calendar: 'read your calendar', search_notes: 'searched your notes' };
const IDEAS = ['Tomorrow I must send the offer to Anna, and prepare the budget meeting of Friday at 10', 'What should I do first today?', 'Write a short email to move a meeting to next week'];

const bubble = (m) => h('div', { class: `msg ${m.role}` }, h('div', { class: 'words' }, lines(m.text)), m.cards?.length > 0 && cardList(m.cards), m.steps?.length > 0 && h('p', { class: 'did' }, `It ${[...new Set(m.steps)].map((s) => DID[s] || s).join(', ')}.`));

export async function chat(root) {
  const { messages } = await api('/chat'), log = h('div', { class: 'log', 'aria-live': 'polite' }), box = h('textarea', { rows: 1, placeholder: 'What is on your mind?', 'aria-label': 'Message' });
  const grow = () => { box.style.height = 'auto'; box.style.height = `${Math.min(220, box.scrollHeight + 2)}px`; }, down = () => { log.lastElementChild?.scrollIntoView({ block: 'end' }); };
  const ideas = h('div', { class: 'ideas' }, h('h2', null, `Hello ${S.profile.name}.`), h('p', null, 'Tell me what you have to do, in your own words. I turn it into tasks, and you check them.'), IDEAS.map((t) => h('button', { type: 'button', onclick: () => { box.value = t; grow(); box.focus(); } }, t)));
  if (messages.length) log.append(...messages.map(bubble)); else log.append(ideas);
  const send = button('Send', async () => {
    const message = box.value.trim(); if (!message) { box.focus(); return; }
    ideas.remove(); const mine = bubble({ role: 'user', text: message }), wait = h('div', { class: 'msg assistant' }, h('div', { class: 'words thinking' }, 'Working on it'));
    log.append(mine, wait); box.value = ''; grow(); down();
    try { const r = await api('/chat', { message }); wait.replaceWith(bubble(r.message)); down(); } catch (e) { wait.remove(); mine.remove(); box.value = message; grow(); throw e; }
  }, 'main');
  box.addEventListener('input', grow);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send.click(); } });
  show(root, h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Chat')), messages.length > 0 && button('Start fresh', () => confirmBox('Start a fresh chat?', 'The conversation is erased. Your tasks stay.', 'Erase conversation', async () => { await api('/chat', {}, 'DELETE'); guard(() => chat(root)); }), 'plain')),
    log, h('div', { class: 'composer' }, box, h('div', { class: 'composer-buttons' }, on('voice') && mic(box), send)));
  if (messages.length) down();
  if (matchMedia('(pointer: fine)').matches) box.focus();
}
