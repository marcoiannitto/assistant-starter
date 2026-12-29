// v.0.5.0 2026-12-29 | Agents: build a workflow step by step, run it, see what every step did.
import { api, ApiError, button, confirmBox, dialog, field, guard, h, lines, mic, select, show, toast } from './ui.js';
import { go, on } from './state.js';
import { cardList } from './cards.js';
import { ACCEPT, readFile } from './files.js';
import { newSkill, skillList } from './skills.js';
import { cleanFlow, EXAMPLES, explain, flowText, KINDS, MAX_STEPS, RULES, WORK } from './flow.js';

let draft = null, startNow = ''; // a workflow you are building, and the run you just started
const copyOf = (x) => structuredClone(x);
const head = (title, text, back, ...right) => h('header', { class: 'page-head' }, h('div', null, back && button(back[0], () => go(back[1]), 'plain back'), h('h1', null, title), text && h('p', null, text)), right);

export async function agents(root, sub) {
  if (!sub) return overview(root);
  if (sub === 'new') return begin(root);
  if (sub === 'build') return draft ? builder(root) : go('agents/new');
  if (sub.startsWith('run-')) return runPage(root, sub.slice(4));
  if (sub.startsWith('list-')) return listPage(root, decodeURIComponent(sub.slice(5)));
  return usePage(root, sub);
}

// ---------- all agents, lists and skills ----------
const chain = (flow) => h('p', { class: 'chain' }, flow.map((s) => h('span', { class: `is-${s.type}` }, KINDS[s.type].name)));
async function overview(root) {
  const redraw = () => guard(() => overview(root)), [a, s] = await Promise.all([api('/agents'), api('/skills')]), wait = a.runs.filter((r) => r.state === 'asking');
  show(root, head('Agents', 'An agent does a whole job in steps. You see every step, and it asks you where you want it to.', null, button('Build an agent', () => go('agents/new'), 'main')),
    wait.map((r) => h('div', { class: 'prepared' }, h('h2', null, `${r.name} waits for your yes`), button('Open', () => go(`agents/run-${r.id}`), 'main small'))),
    a.agents.length ? h('ul', { class: 'skills' }, a.agents.map((x) => h('li', null, h('div', null, h('h3', null, x.name), x.about && h('p', null, x.about), chain(x.flow)), h('div', { class: 'actions' }, button('Use', () => go(`agents/${x.id}`), 'main small'), button('Change', () => { draft = copyOf(x); go('agents/build'); }, 'plain small')))))
      : h('div', { class: 'sub-box' }, h('h2', null, 'You have no agent yet'), h('p', null, 'Look at how one works first. Open an example, try it, then build your own.'), h('div', { class: 'actions' }, EXAMPLES.map((e) => button(e.name, () => { draft = copyOf(e); go('agents/build'); })))),
    a.lists.length > 0 && h('section', { class: 'group' }, h('h2', null, 'My lists'), h('p', { class: 'hint' }, 'What your agents wrote down, after your OK.'), h('ul', { class: 'menu' }, a.lists.map((l) => h('li', null, h('button', { type: 'button', onclick: () => go(`agents/list-${encodeURIComponent(l.list)}`) }, h('strong', null, l.list), h('span', null, `${l.n} ${l.n === 1 ? 'line' : 'lines'}`)))))),
    h('section', { class: 'group' }, h('div', { class: 'foot' }, h('h2', null, 'Skills'), button('New skill', () => newSkill(redraw), 'small')), h('p', { class: 'hint' }, 'A skill is one job in one go: you give it something, you get the result.'), skillList(s.skills, redraw)));
}

// ---------- the beginning ----------
function begin(root) {
  const box = h('textarea', { rows: 6, placeholder: 'When a supplier sends an invoice, I check if it is not a double one and if the amount is under 1,000. Then I put it in my list and send a short reply.', 'aria-label': 'Your job' });
  show(root, head('Which job should it do?', 'Say it as you would tell a new colleague: what comes in, what do you check, what must come out?', ['Agents', 'agents']),
    h('div', { class: 'narrow' }, box, h('div', { class: 'actions' }, button('Make the workflow', async (b) => { b.textContent = 'Thinking about the steps'; try { draft = await api('/agents/propose', { text: box.value }); go('agents/build'); } finally { b.textContent = 'Make the workflow'; } }, 'main'), on('voice') && mic(box)),
      h('h2', { class: 'space' }, 'Or start from an example'), h('ul', { class: 'menu' }, EXAMPLES.map((e) => h('li', null, h('button', { type: 'button', onclick: () => { draft = copyOf(e); go('agents/build'); } }, h('strong', null, e.name), h('span', null, e.about))))),
      h('div', { class: 'actions' }, button('Start with an empty one', () => { draft = { name: '', about: '', flow: [{ type: 'start', text: 'Something comes in', ask: 'Paste the text, or add the file.' }] }; go('agents/build'); }, 'plain'))));
}

// ---------- one step ----------
const ruleNames = Object.entries(RULES).map(([k, r]) => [k, r.name]);
/** The form of a step. It writes into the step while you type. */
function stepForm(s, flow, i, redraw) {
  const bind = (el, key, back = (v) => v) => { el.addEventListener('input', () => { s[key] = back(el.value); }); return el; };
  const known = flow.slice(0, i).flatMap((x) => (Array.isArray(x.fields) ? x.fields : String(x.fields || '').split(',').map((f) => f.trim()).filter(Boolean)));
  const text = field('What happens here?', bind(h('input', { value: s.text || '', maxlength: 120, placeholder: 'In a few words' }), 'text'));
  const how = (label, hint, rows = 3) => field(label, bind(h('textarea', { rows, value: s.how || '' }), 'how'), hint);
  if (s.type === 'start') return [text, field('What do you give it?', bind(h('input', { value: s.ask || '', maxlength: 200 }), 'ask'))];
  if (s.type === 'get') return [text, field('Which facts?', bind(h('input', { value: [].concat(s.fields || []).join(', '), placeholder: 'Supplier, Invoice number, Total' }), 'fields', (v) => v.split(',').map((x) => x.trim()).filter(Boolean)), 'With a comma in between, at most 8.'), how('Anything it should know?', 'For example: Total is the amount with tax.')];
  if (s.type === 'ask') { const w = select([['', 'Only when something is not right'], ['1', 'Every time']], s.always ? '1' : ''); w.addEventListener('change', () => { s.always = !!w.value; }); return [text, field('When must it wait?', w, 'Not right means: a check said no, or a fact is missing or not found in the text.')]; }
  if (s.type === 'check') {
    s.rule ||= known.length ? 'max' : 'words'; if (known.length && !known.includes(s.field)) s.field = known.at(-1);
    const rule = select(ruleNames, s.rule), need = RULES[s.rule].value, stop = select([['', 'Go on, but mark it'], ['1', 'Stop and tell me']], s.stop ? '1' : '');
    rule.addEventListener('change', () => { s.rule = rule.value; redraw(); }); stop.addEventListener('change', () => { s.stop = !!stop.value; });
    const f = select(known.length ? known : [['', 'Add a Get step first']], s.field); f.addEventListener('change', () => { s.field = f.value; });
    return [text, h('div', { class: 'row' }, s.rule !== 'words' && field('This fact', f), field('Rule', rule), need && field({ number: 'Number', text: 'Text', list: 'Name of the list' }[need], bind(h('input', { value: s.value ?? '', inputmode: need === 'number' ? 'decimal' : null }), 'value'))), s.rule === 'words' && how('Your yes or no question', 'Yes means it is fine.', 2), field('And if not?', stop),
      h('p', { class: 'hint' }, s.rule === 'words' ? 'The AI judges this one, so it can be wrong. For amounts, choose a rule with a number.' : 'The computer checks this one, not the AI.')];
  }
  s.work ||= 'draft'; const w = select(Object.entries(WORK), s.work); w.addEventListener('change', () => { s.work = w.value; redraw(); });
  return [text, field('What does it make?', w), s.work === 'list' ? field('Name of the list', bind(h('input', { value: s.list || '', maxlength: 40, placeholder: 'Invoices' }), 'list'), 'All the facts go into it as one line, after your OK.') : how('How should it be?', 'Length, tone, what must be in it, what must not.')];
}
const block = (s, i, state, ...inside) => h('li', { class: `step is-${s.type} ${state || ''}` }, h('span', { class: 'node', 'aria-hidden': 'true' }), h('div', { class: 'step-body' }, h('p', { class: 'kind' }, KINDS[s.type].name), inside));

// ---------- building ----------
function builder(root) {
  const flow = h('ol', { class: 'flow' }), name = h('input', { value: draft.name || '', maxlength: 60, placeholder: 'Invoice check' }), about = h('input', { value: draft.about || '', maxlength: 300, placeholder: 'An invoice comes in, a checked line and a reply come out' }), add = h('div', { class: 'add-step' });
  let open = draft.id || draft.name ? -1 : 0;
  const now = () => ({ ...draft, name: name.value.trim(), about: about.value.trim() });
  name.addEventListener('input', () => { draft.name = name.value; }); about.addEventListener('input', () => { draft.about = about.value; });
  const draw = () => {
    const list = draft.flow, move = (i, by) => { [list[i], list[i + by]] = [list[i + by], list[i]]; open = i + by; draw(); };
    show(flow, list.map((s, i) => (open === i
      ? block(s, i, 'open', stepForm(s, list, i, draw), h('div', { class: 'actions' }, button('Ready', () => { open = -1; draw(); }, 'main small'), i > 1 && button('Up', () => move(i, -1), 'small'), i > 0 && i < list.length - 1 && button('Down', () => move(i, 1), 'small'), i > 0 && button('Remove', () => { list.splice(i, 1); open = -1; draw(); }, 'plain small danger-text')))
      : block(s, i, '', h('h3', null, s.text || 'Say what happens here'), h('p', null, explain(s)), s.how && s.rule !== 'words' && h('p', { class: 'hint' }, s.how), button('Change', () => { open = i; draw(); }, 'plain small')))));
    show(add, list.length < MAX_STEPS ? [h('p', null, 'Add a step'), h('div', { class: 'kinds' }, Object.entries(KINDS).filter(([k]) => k !== 'start').map(([k, x]) => h('button', { type: 'button', onclick: () => { list.push({ type: k, text: '' }); open = list.length - 1; draw(); flow.lastElementChild.querySelector('input').focus(); } }, h('strong', null, x.name), h('span', null, x.about))))] : h('p', { class: 'hint' }, `${MAX_STEPS} steps is the maximum. Is the job longer, make two agents of it.`));
  };
  draw();
  /** A step that is not right yet opens by itself, with the reason below. */
  const right = () => { try { return cleanFlow(draft.flow); } catch (e) { const n = /^Step (\d+)/.exec(e.message); if (n) { open = n[1] - 1; draw(); flow.children[open].scrollIntoView({ block: 'center' }); } throw new ApiError(e.message); } };
  const save = async () => { right(); const a = (await api(draft.id ? `/agents/${draft.id}` : '/agents', now(), draft.id ? 'PUT' : 'POST')).agent; draft = null; toast('Agent saved'); go(`agents/${a.id}`); };
  const copy = () => { const text = flowText({ ...now(), name: name.value.trim() || 'My agent', flow: right() }); copyBox(text); };
  show(root, head(draft.id ? 'Change your agent' : 'Your workflow', 'Read it from top to bottom. Is this how the job goes? Change what is not right.', ['Agents', 'agents']),
    h('div', { class: 'narrow' }, field('Name', name), field('What does it do?', about), flow, add,
      h('div', { class: 'actions sticky' }, button('Save agent', save, 'main'), button('Copy my workflow', copy), draft.id && button('Delete', () => confirmBox('Delete this agent?', `"${draft.name}" is erased and cannot be brought back. Your lists stay.`, 'Delete agent', async () => { await api(`/agents/${draft.id}`, {}, 'DELETE'); draft = null; go('agents'); }), 'plain danger-text'))));
}
/** The whole workflow as text, to build it again somewhere else. */
function copyBox(text) {
  const box = h('textarea', { rows: 14, readonly: '', 'aria-label': 'Your workflow as text' }); box.value = text;
  dialog('Copy my workflow', [h('p', null, 'All steps and instructions as text. Give it to your IT team, use it to build the same in n8n, or paste it in another AI.'), h('p', { class: 'hint' }, 'It holds your instructions, not the texts you gave it.'), box], [button('Copy text', async () => { try { await navigator.clipboard.writeText(text); } catch { box.select(); throw new Error('Copying is blocked here. The text is selected, copy it yourself.'); } toast('Copied'); }, 'main')]);
}

// ---------- using ----------
async function usePage(root, id) {
  const { agent: a } = await api(`/agents/${id}`), sample = EXAMPLES.find((e) => e.name === a.name)?.sample;
  const box = h('textarea', { class: 'give', rows: 10, 'aria-label': 'What you give' }), file = h('input', { type: 'file', accept: ACCEPT, hidden: true });
  const take = (f) => guard(async () => { toast('Reading the file'); const t = await readFile(f); box.value = (box.value ? box.value.trimEnd() + '\n\n' : '') + t; toast(`${f.name} is in the box`); });
  file.addEventListener('change', () => { if (file.files[0]) take(file.files[0]); file.value = ''; });
  box.addEventListener('dragover', (e) => e.preventDefault()); box.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); take(f); } });
  show(root, head(a.name, a.flow[0].ask, ['Agents', 'agents'], button('Change', () => { draft = copyOf(a); go('agents/build'); }, 'plain')), box,
    h('div', { class: 'actions' }, button('Start', async () => { const { run } = await api(`/agents/${id}/run`, { text: box.value }); startNow = run.id; go(`agents/run-${run.id}`); }, 'main'), button('Add a file', () => file.click()), sample && button('Try an example', () => { box.value = sample; box.focus(); }), on('voice') && mic(box)), file,
    h('h2', { class: 'space' }, 'What will happen'), h('ol', { class: 'flow' }, a.flow.map((s, i) => block(s, i, '', h('h3', null, s.text), h('p', null, explain(s))))));
}

async function runPage(root, id) {
  let { run: r } = await api(`/runs/${id}`), busy = false, failed = '', editing = -1;
  const a = await api(`/agents/${r.agent_id}`).then((x) => x.agent).catch(() => null), alive = () => location.hash === `#/agents/run-${id}`;
  const factsNow = () => Object.assign({}, ...r.results.map((x) => x?.data || {}));
  const forward = async () => {
    busy = true; failed = ''; draw();
    try { while (r.state === 'running' && alive()) { r = (await api(`/runs/${id}/next`, {})).run; if (alive()) draw(); } } catch (e) { failed = e.message; }
    busy = false; if (alive()) { draw(); if (r.state === 'asking') root.querySelector('.step.asking')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  };
  const again = async (i) => { cleanFlow(a.flow); await api(`/agents/${a.id}`, a, 'PUT'); r = (await api(`/runs/${id}/redo`, { from: i })).run; editing = -1; forward(); };
  const table = (x) => h('dl', { class: 'facts-table' }, Object.entries(x.data).map(([k, v]) => [h('dt', null, k), h('dd', { class: !v || x.unsure?.includes(k) ? 'doubt' : '' }, v || 'not in the text', x.unsure?.includes(k) && h('span', null, ' (not found like this in the text)'))]));
  function askBox() {
    const list = r.results.slice(r.flow.reduce((n, s, i) => (s.type === 'ask' && r.results[i]?.state === 'ok' ? i : n), 0)).flatMap((x) => (x.state === 'no' ? [x.text] : x.doubts || [])), f = Object.fromEntries(Object.entries(factsNow()).map(([k, v]) => [k, h('input', { value: v })])), keys = Object.keys(f);
    const reply = async (ok) => { r = (await api(`/runs/${id}/answer`, { ok, data: Object.fromEntries(keys.map((k) => [k, f[k].value])) })).run; if (ok) forward(); else draw(); };
    return [list.length > 0 && h('ul', { class: 'doubts' }, list.map((x) => h('li', null, x))), keys.length > 0 && h('details', { open: list.length > 0 }, h('summary', null, 'The facts, correct them if needed'), keys.map((k) => field(k, f[k]))), h('div', { class: 'actions' }, button('Yes, go on', () => reply(true), 'main'), button('No, stop', () => reply(false)))];
  }
  function result(s, i) {
    const x = r.results[i];
    if (editing === i) { const list = a.flow; return [stepForm(list[i], list, i, draw), h('div', { class: 'actions' }, button('Save and try again from here', () => again(i), 'main small'), button('Cancel', () => runPage(root, id), 'plain small'))]; }
    if (!x) return [h('h3', null, s.text), i === r.at && busy && h('p', { class: 'thinking' }, 'Working on it'), i === r.at && !busy && r.state === 'running' && [failed && h('p', { class: 'doubt' }, failed), button(failed ? 'Try again' : 'Go on', () => { forward(); }, 'main small')]];
    const change = i > 0 && a && r.has_text && !busy && x.state !== 'asking' && a.flow[i]?.type === s.type && button('Change this step', () => { editing = i; draw(); }, 'plain small');
    return [h('h3', null, s.text), x.text && h('div', { class: 'outcome' }, lines(x.text)), s.type === 'get' && x.data && table(x), x.state === 'asking' && askBox(), x.cards?.length > 0 && cardList(r.cards.filter((c) => x.cards.includes(c.id))), change];
  }
  const STATE = { running: 'Working through the steps.', asking: 'It waits for your yes.', stopped: 'It stopped, as you told it to. Nothing after that step was done.', done: 'Finished. What is yellow waits for your OK.', closed: 'You finished this one.' };
  function draw() {
    show(root, head(r.name, busy ? STATE.running : failed ? 'A step did not work. Nothing is lost.' : STATE[r.state], ['Agents', 'agents']),
      h('ol', { class: 'flow run', 'aria-live': 'polite' }, r.flow.map((s, i) => block(s, i, editing === i ? 'open' : r.results[i]?.state || (i === r.at && busy ? 'now' : 'later'), result(s, i)))),
      !busy && ['done', 'stopped'].includes(r.state) && h('div', { class: 'actions' }, button('Done with this', async () => { await api(`/runs/${id}/close`, {}); toast('Finished. What you saved stays.'); go('agents'); }, 'main'), a && button('Use it again', () => go(`agents/${a.id}`))),
      !busy && ['done', 'stopped'].includes(r.state) && h('p', { class: 'hint' }, 'The text you gave is erased when you press Done with this, or after 30 days.'));
  }
  draw();
  if (startNow === id) { startNow = ''; forward(); }
}

// ---------- lists ----------
/** Excel would run a cell that begins with = or @, so those get a quote in front. */
const cell = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t) && !/^-?[\d.,\s]+$/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
async function listPage(root, name) {
  const { rows } = await api(`/lists?name=${encodeURIComponent(name)}`), cols = [...new Set(rows.flatMap((r) => Object.keys(r.data)))], redraw = () => listPage(root, name);
  const load = () => { const csv = '\ufeff' + [['Added', ...cols], ...rows.map((r) => [r.created_at.slice(0, 10), ...cols.map((c) => r.data[c])])].map((l) => l.map(cell).join(',')).join('\r\n'), url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), l = h('a', { href: url, download: `${name.replace(/[^\p{L}\p{N} _-]/gu, '')}.csv` }); document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  show(root, head(name, `${rows.length} ${rows.length === 1 ? 'line' : 'lines'}, newest first.`, ['Agents', 'agents'], rows.length > 0 && button('Download for Excel', load, 'main')),
    rows.length ? h('div', { class: 'table', tabindex: '0', role: 'region', 'aria-label': name }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Added'), cols.map((c) => h('th', null, c)), h('th', null, ''))), h('tbody', null, rows.map((r) => h('tr', null, h('td', null, new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })), cols.map((c) => h('td', null, r.data[c] || '')), h('td', null, button('Delete', async () => { await api(`/lists/${r.id}`, {}, 'DELETE'); await redraw(); toast('Line deleted', async () => { await api(`/lists/${r.id}/restore`, {}); await redraw(); }); }, 'plain small'))))))) : h('p', { class: 'quiet' }, 'Nothing in this list yet.'));
}
