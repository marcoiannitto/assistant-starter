// v.0.1.0 2026-12-29 | The first start: the assistant asks who you are. Four short steps.
import { api, button, h, show } from './ui.js';
import { S } from './state.js';
import { profileParts } from './profile.js';
import { brainForm } from './brain.js';

export function setup(root, finished) {
  const parts = profileParts(S.profile); let step = 0;
  const pages = [
    ['Who are you?', 'Your assistant works better when it knows you. You can change everything later.', parts.you],
    ['How does your day look?', 'Tasks are planned inside these hours.', parts.day],
    ['How should it work for you?', 'These are the rules it follows every time.', parts.way],
    ['Which AI does the thinking?', 'The built-in one works right away. You can switch at any time, and nothing else changes.', null],
  ];
  const draw = async () => {
    const [title, text, body] = pages[step], slot = h('div'), last = step === 3;
    show(root, h('main', { class: 'setup' }, h('p', { class: 'progress' }, `Step ${step + 1} of 4`), h('h1', null, title), h('p', { class: 'lead' }, text), body || slot,
      h('div', { class: 'actions' }, !last && button('Continue', async () => {
        if (step === 0 && !parts.read().name.trim()) throw new Error('Please fill in your first name.');
        if (step === 2) S.profile = (await api('/profile', parts.read(), 'PUT')).profile;
        step++; await draw(); scrollTo(0, 0);
      }, 'main'), step > 0 && button('Back', async () => { step--; await draw(); }, 'plain'), last && button('Decide later', finished, 'plain'))));
    if (last) await brainForm(slot, finished);
  };
  return draw();
}
