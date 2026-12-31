// v.0.8.0 2026-12-31 | Connections and reminders: log in once, then the assistant sees your mail and calendar.
import { api, button, confirmBox, field, guard, h, niceDay, select, show, toast } from './ui.js';
import { S } from './state.js';

export async function connections(box) {
  const c = await api('/connect'), again = () => guard(() => connections(box)), out = h('div', { 'aria-live': 'polite' });
  if (!c.hasKey) {
    const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste the key' });
    show(box, h('p', null, 'Your assistant can read your mail and your calendar. It needs one free account at Composio, the service that takes care of the logins. You do this once.'),
      h('ol', { class: 'do' }, h('li', null, h('a', { href: 'https://dashboard.composio.dev', target: '_blank', rel: 'noopener noreferrer' }, 'Open Composio'), ' and make a free account.'), h('li', null, 'Choose ', h('strong', null, 'Platform'), ', then ', h('strong', null, 'Settings'), ', then ', h('strong', null, 'API Keys'), '.'), h('li', null, 'Copy the key and paste it here.')),
      field('Key', key, 'It is stored locked and never shown again.'), h('div', { class: 'actions' }, button('Continue', async () => { await api('/connect/key', { key: key.value }, 'PUT'); toast('The key works. One more step: connect your mailbox.'); again(); }, 'main')),
      h('p', { class: 'hint' }, 'Good to know: your mail and meetings pass through Composio on their way to this app. For a work account, ask your company first.'));
    return;
  }
  const any = c.services.some((s) => s.on);
  const check = async () => {
    show(out, h('p', null, 'Reading a little of each'));
    try {
      const r = await api('/connect/check'), day = new Date().toLocaleDateString('en-CA', { timeZone: S.profile.timezone });
      show(out, h('div', { class: 'sub-box' }, r.mails && [h('h2', null, 'Newest mails'), r.mails.length ? h('ul', null, r.mails.map((m) => h('li', null, `${m.from.replace(/ <.*/, '')}: ${m.subject || 'no subject'}`))) : h('p', null, 'No mails in the last 7 days.')], r.events && [h('h2', null, 'Next meetings'), r.events.length ? h('ul', null, r.events.map((e) => h('li', null, `${niceDay(e.day, day)}: ${e.title}`))) : h('p', null, 'No meetings in the next two weeks.')]));
    } catch (e) { show(out); throw e; }
  };
  show(box, c.trouble && h('div', { class: 'warn' }, h('p', null, 'The connection service does not answer right now.')),
    !any && !c.trouble && h('div', { class: 'tip' }, h('p', null, h('strong', null, 'One more step. '), 'The key works, but no mailbox is connected yet. Press Connect at yours and log in.')),
    h('p', null, 'Press Connect, log in, and you come back here. It reads your mail and calendar. It writes only what you approve: an event on a card, or a draft you save with a button. It never sends a mail.'),
    c.services.map((s) => h('div', { class: 'toggle still' }, h('span', null, h('strong', null, s.name), h('span', null, s.on ? `Connected: ${s.gives}` : s.note)),
      s.on ? button('Disconnect', async () => { await api(`/connect/service/${s.id}`, {}, 'DELETE'); toast(`${s.name} is disconnected`); again(); }, 'plain small') : button('Connect', async () => { const { url } = await api('/connect/login', { service: s.id }); location.href = url; }, 'main small'))),
    any && h('div', { class: 'actions' }, button('Check that it works', check)), out,
    h('p', { class: 'hint' }, 'The login page shows the name "Composio". That is correct.'),
    button('Remove the key and all connections', () => confirmBox('Remove all connections?', 'You are logged out of mail and calendar here. Your tasks stay.', 'Remove connections', async () => { await api('/connect/key', {}, 'DELETE'); again(); }), 'plain danger-text'));
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
export async function reminders(box) {
  const again = () => guard(() => reminders(box)), can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const reg = can ? await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready) : null, sub = await reg?.pushManager.getSubscription(), e = (await api('/today')).evening;
  const hour = select([['off', 'Do not ask me'], ...Array.from({ length: 12 }, (_, i) => [i + 12, `${i + 12}:00`])], e.off ? 'off' : Math.floor(e.at / 60));
  hour.addEventListener('change', () => guard(async () => { await api('/evening', { hour: hour.value }, 'PUT'); toast('Saved'); }));
  show(box, h('p', null, 'Two short messages a day: in the morning when your day is ready, and in the evening one question.'),
    !can ? h('div', { class: 'warn' }, h('p', null, 'This browser cannot show reminders. On an iPhone: first add this page to the Home Screen, then open it from there.')) :
      sub ? h('div', { class: 'actions' }, button('Send me a test', async () => { await api('/push/test', {}); toast('Sent. It can take a few seconds.'); }), button('Switch off on this device', async () => { await api('/push/off', { endpoint: sub.endpoint }); await sub.unsubscribe(); again(); }, 'plain'))
        : h('div', { class: 'actions' }, button('Remind me on this device', async () => {
          if (await Notification.requestPermission() !== 'granted') throw new Error('Reminders are blocked. Allow notifications for this site in your browser settings.');
          const { key } = await api('/push'), s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
          await api('/push', { endpoint: s.endpoint }); toast('Reminders are on'); again();
        }, 'main')),
    field('Evening question: anything new for tomorrow?', hour, 'Only on your working days.'));
}
