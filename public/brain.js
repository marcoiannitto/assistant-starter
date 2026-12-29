// v.0.1.0 2026-12-29 | Choose, test and save the AI brain. Used in the setup and in More.
import { api, button, field, h, select, show, toast } from './ui.js';
import { S } from './state.js';

export async function brainForm(root, saved) {
  const b = await api('/brain'), form = h('div', { class: 'brain-form' });
  let id = b.now.id;
  const draw = () => {
    const c = b.choices.find((x) => x.id === id), current = b.now.id === id, result = h('div', { class: 'result', 'aria-live': 'polite' }), slot = h('div');
    const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: c.hasKey ? 'Saved. Paste a new one to replace it' : 'Paste your key' }), url = h('input', { type: 'url', value: (current && b.now.url) || '', placeholder: 'https://ai.mycompany.com/v1' });
    let model;
    const setModels = (list, best) => { const keep = current && list.includes(b.now.model) ? b.now.model : best; model = list.length ? select(list, keep) : h('input', { value: current ? b.now.model : '', placeholder: 'Name of the model' }); show(slot, field('Model', model)); };
    const read = () => ({ id, key: key.value.trim(), url: url.value.trim(), model: model.value });
    const load = async () => { const r = await api('/brain/models', { id, key: key.value.trim(), url: url.value.trim() }); setModels(r.models, r.best); };
    if (c.models) setModels(c.models, c.models[0]); else { setModels(current && b.now.model ? [b.now.model] : [], b.now.model); if (c.hasKey) load().catch(() => {}); }
    key.addEventListener('change', () => { if (key.value.trim()) load().catch((e) => toast(e.message)); });
    const line = (ok, yes, no) => h('li', { class: ok ? 'ok' : 'bad' }, ok ? yes : no);
    show(form,
      h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'AI brain' }, b.choices.map((x) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'brain', checked: x.id === id, onchange: () => { id = x.id; draw(); form.querySelector('input:checked').focus(); } }), h('span', null, h('strong', null, x.name), h('span', null, x.about))))),
      c.ownUrl && field('Address', url, 'Ask your IT team for the "OpenAI-compatible" address. It must be reachable from the internet.'),
      (c.needsKey || c.ownUrl) && field(c.needsKey ? 'Your key' : 'Key, if it needs one', key, 'It is stored locked and never shown again.'),
      c.keyPage && h('p', { class: 'hint' }, h('a', { href: c.keyPage, target: '_blank', rel: 'noopener noreferrer' }, `Get a key from ${c.name}`), '. Add a little credit there, and switch automatic top-up off.'),
      slot, c.ownUrl && button('Show its models', load, 'plain small'),
      result,
      h('div', { class: 'actions' }, button('Test it', async () => {
        show(result, h('p', null, 'Giving it a small exam'));
        try {
          const r = await api('/brain/test', read()), good = r.tools && r.dates;
          show(result, h('ul', { class: 'exam' }, line(true, `It answers (${r.seconds} seconds)`), line(r.tools, 'It can use your tools', 'It did not use a tool, so it cannot make tasks'), line(r.dates, 'It understands dates', 'It got a date wrong')), h('p', null, good ? 'Passed. You can use this brain.' : 'Not good enough for this work. Try again, or choose another model.'));
        } catch (e) { show(result); throw e; }
      }), button('Use this brain', async () => { const r = await api('/brain', read(), 'PUT'); S.brain = r.brain; toast(`Your assistant now uses ${id === 'own' ? r.brain.model : r.brain.name}`); key.value = ''; await saved?.(); }, 'main')));
  };
  draw(); show(root, form);
  return b;
}
