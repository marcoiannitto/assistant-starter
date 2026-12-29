// v.0.1.0 2026-12-29 | Meeting notes. Saved while you type.
import { api, button, confirmBox, guard, h, lines, mic, niceDay, show, toast } from './ui.js';
import { go, on, S } from './state.js';
import { cardList } from './cards.js';

export async function notes(root, id) {
  if (id) return one(root, id);
  const { notes: list } = await api('/notes'), now = new Date().toLocaleDateString('en-CA', { timeZone: S.profile.timezone });
  show(root, h('header', { class: 'page-head' }, h('div', null, h('h1', null, 'Meeting notes')), button('New note', async () => { const { note } = await api('/notes', {}); go(`notes/${note.id}`); }, 'main')),
    list.length ? h('ul', { class: 'list' }, list.map((n) => h('li', { class: 'task' }, h('button', { type: 'button', class: 'task-text', onclick: () => go(`notes/${n.id}`) }, h('strong', null, n.title), h('span', { class: 'facts' }, h('span', null, niceDay(n.day, now)), h('span', null, n.start || 'Empty')))))) : h('p', { class: 'quiet' }, 'No notes yet. Start one in your next meeting, or paste what you have.'));
}
async function one(root, id) {
  const { note } = await api(`/notes/${id}`), title = h('input', { class: 'note-title', value: note.title, 'aria-label': 'Title' }), text = h('textarea', { class: 'note-text', value: note.text, placeholder: 'Type, paste or speak your notes', 'aria-label': 'Notes' }), state = h('span', { class: 'hint' }, 'Saved'), out = h('div', { class: 'note-out' });
  let timer, dirty = false;
  const save = async () => { clearTimeout(timer); if (!dirty) return; dirty = false; state.textContent = 'Saving'; try { await api(`/notes/${id}`, { title: title.value, text: text.value }, 'PUT'); state.textContent = 'Saved'; } catch (e) { dirty = true; state.textContent = 'Not saved'; throw e; } };
  const later = () => { dirty = true; state.textContent = 'Not saved yet'; clearTimeout(timer); timer = setTimeout(() => guard(save), 1200); };
  title.addEventListener('input', later); text.addEventListener('input', later);
  window.addEventListener('hashchange', () => guard(save), { once: true });
  show(root, h('header', { class: 'page-head' }, button('All notes', async () => { await save(); go('notes'); }, 'plain'), state), title, text,
    h('div', { class: 'actions' }, button('Turn into actions', async (b) => { await save(); b.textContent = 'Reading your notes'; try { const r = await api(`/notes/${id}/actions`, {}); show(out, h('h2', null, 'From this meeting'), lines(r.text), cardList(r.cards)); out.scrollIntoView({ behavior: 'smooth' }); } finally { b.textContent = 'Turn into actions'; } }, 'main'), on('voice') && mic(text),
      button('Delete note', () => confirmBox('Delete this note?', 'It cannot be brought back. Tasks you saved from it stay.', 'Delete note', async () => { dirty = false; clearTimeout(timer); await api(`/notes/${id}`, {}, 'DELETE'); toast('Note deleted'); go('notes'); }), 'plain danger-text')), out);
}
