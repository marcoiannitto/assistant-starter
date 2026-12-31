// v.1.0.0 2026-12-31 | Agents: build a workflow, see the instructions it becomes, let it work, see what it did and why.
import { api, ApiError, button, confirmBox, dialog, field, guard, h, lines, mic, select, show, toast } from './ui.js';
import { go, on } from './state.js';
import { cardList } from './cards.js';
import { ACCEPT, readFile } from './files.js';
import { dayPicker, newSkill, skillList } from './skills.js';
import { appText, cleanFlow, EXAMPLES, explain, flowText, instructionParts, isOwn, isSelf, isTimed, KINDS, MAX_FILE, MAX_STEPS, powers, proposal, RULES, setPower, skillFile, skillText, SOURCES, useMailbox, wantsMail, withFile, WORK } from './flow.js';

let draft = null, startNow = ''; const unsaved = {}; // a workflow you are building, the run you just started, and texts you did not save yet
const copyOf = (x) => structuredClone(x);
const head = (title, text, back, ...right) => h('header', { class: 'page-head' }, h('div', null, back && button(back[0], () => go(back[1]), 'plain back'), h('h1', null, title), text && h('p', null, text)), right);

export async function agents(root, sub) {
  if (!sub) return overview(root);
  if (sub === 'new') return begin(root);
  if (sub === 'build') return draft ? builder(root) : go('agents/new');
  if (sub.startsWith('text-')) return textPage(root, sub.slice(5));
  if (sub.startsWith('run-')) return runPage(root, sub.slice(4));
  if (sub.startsWith('list-')) return listPage(root, decodeURIComponent(sub.slice(5)));
  return usePage(root, sub);
}

// ---------- all agents, lists and skills ----------
const chain = (flow) => h('p', { class: 'chain' }, flow.map((s) => h('span', { class: `is-${s.type}` }, KINDS[s.type].name)));
async function overview(root) {
  const redraw = () => guard(() => overview(root)), [a, s] = await Promise.all([api('/agents'), api('/skills')]), wait = a.runs.filter((r) => r.state === 'asking');
  show(root, head('Agents', 'You draw the work, the app turns it into instructions, the agent follows them.', null, button('Build an agent', () => go('agents/new'), 'main')),
    wait.map((r) => h('div', { class: 'prepared' }, h('h2', null, `${r.name} waits for your yes`), button('Open', () => go(`agents/run-${r.id}`), 'main small'))),
    a.agents.length ? h('ul', { class: 'skills' }, a.agents.map((x) => h('li', null, h('div', null, h('h3', null, x.name), x.about && h('p', null, x.about), chain(x.flow), isTimed(x.flow) && h('p', { class: x.state === 'on' ? 'timed' : 'hint' }, x.state === 'on' ? `Works by itself. ${explain(x.flow[0]).replace('By itself, e', 'E')}` : 'Not started yet')), h('div', { class: 'actions' }, button(isSelf(x.flow) ? 'Open' : 'Use', () => go(`agents/${x.id}`), 'main small'), button('Change', () => { draft = copyOf(x); go('agents/build'); }, 'plain small')))))
      : h('div', { class: 'sub-box' }, h('h2', null, 'You have no agent yet'), h('p', null, 'Look at how one works first. Open an example, try it, then build your own.'), h('div', { class: 'actions' }, EXAMPLES.map((e) => button(e.name, () => { draft = copyOf(e); go('agents/build'); })))),
    a.lists.length > 0 && h('section', { class: 'group' }, h('h2', null, 'My lists'), h('p', { class: 'hint' }, 'What your agents wrote down, after your OK.'), h('ul', { class: 'menu' }, a.lists.map((l) => h('li', null, h('button', { type: 'button', onclick: () => go(`agents/list-${encodeURIComponent(l.list)}`) }, h('strong', null, l.list), h('span', null, `${l.n} ${l.n === 1 ? 'line' : 'lines'}`)))))),
    h('section', { class: 'group' }, h('div', { class: 'foot' }, h('h2', null, 'Skills'), button('New skill', () => newSkill(redraw), 'small')), h('p', { class: 'hint' }, 'A skill is one job in one go: you give it something, you get the result.'), skillList(s.skills, redraw)));
}

// ---------- the beginning ----------
function begin(root) {
  const box = h('textarea', { rows: 6, placeholder: 'Every morning, look which clients did not answer my offer after 3 days, and write them a short friendly reminder. I want to see it before it goes out.', 'aria-label': 'Your job' });
  show(root, head('Which job should it do?', 'Say it as you would tell a new colleague: what comes in, what do you check, what must come out?', ['Agents', 'agents']),
    h('div', { class: 'narrow' }, box, h('div', { class: 'actions' }, button('Make the workflow', async (b) => { b.textContent = 'Thinking about the steps'; try { draft = await api('/agents/propose', { text: box.value }); go('agents/build'); } finally { b.textContent = 'Make the workflow'; } }, 'main'), on('voice') && mic(box)),
      h('h2', { class: 'space' }, 'Or start from an example'), h('ul', { class: 'menu' }, EXAMPLES.map((e) => h('li', null, h('button', { type: 'button', onclick: () => { draft = copyOf(e); go('agents/build'); } }, h('strong', null, e.name), h('span', null, e.about))))),
      h('div', { class: 'actions' }, button('Start with an empty one', () => { draft = { name: '', about: '', flow: [{ type: 'start', text: 'When I need it', when: 'press' }] }; go('agents/build'); }, 'plain'))));
}

// ---------- one step ----------
const ruleNames = Object.entries(RULES).map(([k, r]) => [k, r.name]);
/** The form of a step. It writes into the step while you type, and `changed` lets the page follow. */
function stepForm(s, flow, i, redraw, changed = () => {}) {
  const self = isSelf(flow), bind = (el, key, back = (v) => v) => { const f = () => { s[key] = back(el.value); changed(); }; el.addEventListener('input', f); if (el.tagName === 'SELECT') el.addEventListener('change', f); return el; };
  const known = flow.slice(0, i).flatMap((x) => (Array.isArray(x.fields) ? x.fields : String(x.fields || '').split(',').map((f) => f.trim()).filter(Boolean)));
  const text = field('What happens here?', bind(h('input', { value: s.text || '', maxlength: 120, placeholder: 'In a few words' }), 'text'));
  const how = (label, hint, rows = 3) => (isOwn({ flow }) ? h('p', { class: 'hint' }, 'What the AI must do here is in your skill file. Change the words there.') : field(label, bind(h('textarea', { rows, value: s.how || '' }), 'how'), hint));
  if (s.type === 'start') {
    const when = select([['press', 'When I press the button'], ['time', 'By itself, at a set time'], ['give', 'When I give it a text or a file']], self ? s.when : 'give');
    when.addEventListener('change', () => { s.when = when.value; if (s.when === 'time') { s.days ||= '12345'; s.hour ??= 8; s.max ??= 5; s.again ??= 7; } redraw(); });
    if (s.when === 'press') return [text, field('When does it start?', when, 'It gets the information itself. You choose where in the Get step.')];
    if (!self) return [text, field('When does it start?', when), field('What do you give it?', bind(h('input', { value: s.ask || '', maxlength: 200 }), 'ask'))];
    const days = dayPicker([...String(s.days)].map(Number)); days.box.addEventListener('click', () => { s.days = days.value().join(''); changed(); });
    return [text, field('When does it start?', when), h('div', { class: 'field' }, h('span', { class: 'label' }, 'On these days'), days.box), field('At', bind(select(Array.from({ length: 24 }, (_, n) => [n, `${String(n).padStart(2, '0')}:00`]), s.hour), 'hour', Number), 'It starts within the hour. Your phone and laptop can be off.')];
  }
  if (self && s.type === 'get') {
    s.from ||= (flow.some((x) => ['inbox', 'waiting'].includes(x.from)) ? 'plan' : 'inbox'); s.wait ??= 3; s.count ??= 10;
    const from = select(Object.entries(SOURCES), s.from); from.addEventListener('change', () => { s.from = from.value; redraw(); });
    return [text, field('Where must it look?', from, s.from === 'inbox' ? 'Without advertising and social media. The emails stay unread.' : ''), s.from === 'inbox' && field('How many at most', bind(h('input', { type: 'number', min: 1, max: 15, value: s.count, inputmode: 'numeric' }), 'count')), s.from === 'waiting' && field('Days without an answer', bind(h('input', { type: 'number', min: 1, max: 30, value: s.wait, inputmode: 'numeric' }), 'wait')), how('Anything it should know?')];
  }
  if (self && s.type === 'check') return [text, how('What must be true to go on?', 'It leaves out the others and tells you why.'), h('p', { class: 'hint' }, 'The AI judges this, so say it clearly. Better words give better choices.')];
  if (self && s.type === 'ask') return [text, h('p', { class: 'hint' }, 'It never sends anything. You get a draft and decide.')];
  if (s.type === 'start') return [text, field('What do you give it?', bind(h('input', { value: s.ask || '', maxlength: 200 }), 'ask'))];
  if (s.type === 'get') return [text, field('Which facts?', bind(h('input', { value: [].concat(s.fields || []).join(', '), placeholder: 'Supplier, Invoice number, Total' }), 'fields', (v) => v.split(',').map((x) => x.trim()).filter(Boolean)), 'With a comma in between, at most 8.'), how('Anything it should know?', 'For example: Total is the amount with tax.')];
  if (s.type === 'ask') { const w = select([['', 'Only when something is not right'], ['1', 'Every time']], s.always ? '1' : ''); w.addEventListener('change', () => { s.always = !!w.value; changed(); }); return [text, field('When must it wait?', w, 'Not right means: a check said no, or a fact is missing or not found in the text.')]; }
  if (s.type === 'check') {
    s.rule ||= known.length ? 'max' : 'words'; if (known.length && !known.includes(s.field)) s.field = known.at(-1);
    const rule = select(ruleNames, s.rule), need = RULES[s.rule].value, stop = select([['', 'Go on, but mark it'], ['1', 'Stop and tell me']], s.stop ? '1' : '');
    rule.addEventListener('change', () => { s.rule = rule.value; redraw(); }); stop.addEventListener('change', () => { s.stop = !!stop.value; changed(); });
    const f = select(known.length ? known : [['', 'Add a Get step first']], s.field); f.addEventListener('change', () => { s.field = f.value; changed(); });
    return [text, h('div', { class: 'row' }, s.rule !== 'words' && field('This fact', f), field('Rule', rule), need && field({ number: 'Number', text: 'Text', list: 'Name of the list' }[need], bind(h('input', { value: s.value ?? '', inputmode: need === 'number' ? 'decimal' : null }), 'value'))), s.rule === 'words' && how('Your yes or no question', 'Yes means it is fine.', 2), field('And if not?', stop),
      h('p', { class: 'hint' }, s.rule === 'words' ? 'The AI judges this one, so it can be wrong. For amounts, choose a rule with a number.' : 'The computer checks this one, not the AI.')];
  }
  s.work ||= 'draft'; const w = select(Object.entries(WORK).filter(([k]) => !self || k !== 'list'), s.work); w.addEventListener('change', () => { s.work = w.value; redraw(); });
  const to = select([['', 'Only show it to me'], ['1', 'After my OK, in my email drafts']], s.box ? '1' : ''); to.addEventListener('change', () => { if (to.value) s.box = true; else delete s.box; redraw(); });
  return [text, field('What does it make?', w), s.work === 'draft' && field('What may it do with the email?', to, 'It never sends it. You do.'), s.work === 'list' ? field('Name of the list', bind(h('input', { value: s.list || '', maxlength: 40, placeholder: 'Invoices' }), 'list'), 'All the facts go into it as one line, after your OK.') : s.work === 'event' ? how('When and how?', 'Which appointments, how long, what must be in the name. It invites nobody.') : how('How should it be?', 'Length, tone, what must be in it, what must not.')];
}
const block = (s, i, state, ...inside) => h('li', { class: `step is-${s.type} ${state || ''}` }, h('span', { class: 'node', 'aria-hidden': 'true' }), h('div', { class: 'step-body' }, h('p', { class: 'kind' }, KINDS[s.type].name), inside));

// ---------- building: the workflow on the left, the instructions it becomes on the right ----------
function builder(root) {
  const flow = h('ol', { class: 'flow' }), name = h('input', { value: draft.name || '', maxlength: 60, placeholder: 'Inbox overview' }), about = h('input', { value: draft.about || '', maxlength: 300, placeholder: 'Make sure that nobody is forgotten' }), add = h('div', { class: 'add-step' }), paper = h('div', { class: 'paper', 'aria-live': 'off' }), guards = h('div', { class: 'guards' });
  let open = draft.id || draft.name ? -1 : 0, lit = false;
  const now = () => ({ ...draft, name: name.value.trim(), about: about.value.trim() });
  /** Writes the instructions again. The lines of the step you are changing light up. */
  const note = h('p', { class: 'hint' }), warn = h('div'), can = h('div', { class: 'sub-box' });
  const tools = h('div', { class: 'actions' }), adds = h('p');
  const write = () => { const a = now(); show(paper, isOwn(a) ? h('p', null, skillText(a)) : paperOf(a, (p) => p.step !== null && p.step === open)); adds.textContent = appText(a); adds.className = lit ? 'lit' : ''; };
  const limit = (key, low, high, before, after) => { const i = h('input', { type: 'number', min: low, max: high, value: draft.flow[0][key] ??= key === 'max' ? 5 : 7, inputmode: 'numeric', 'aria-label': `${before} ${after}` }); i.addEventListener('input', () => { draft.flow[0][key] = i.value; write(); }); return h('li', null, `${before} `, i, ` ${after}`); };
  /** Giving or taking a power changes the workflow, and the workflow changes the instructions. */
  const power = (what, label, options) => { const s = select(options, powers(draft.flow)[what]); s.addEventListener('change', () => { const f = setPower(draft.flow, what, s.value); if (f.length > MAX_STEPS) { s.value = powers(draft.flow)[what]; toast(`${MAX_STEPS} steps is the maximum. Remove one first.`); return; } draft.flow = f; open = -1; lit = true; draw(); toast(s.value === 'no' ? 'The block is gone, and so is the power' : isOwn(draft) ? 'The app allows it now. Say in your skill file when to use it' : 'Look at the workflow and the skill: both changed'); }); return field(label, s); };
  const drawPowers = () => show(can, h('h2', null, 'What may it do?'), h('div', { class: 'row' }, power('mail', 'Emails', [['no', 'Not write'], ['show', 'Write, show me'], ['box', 'Save in my drafts']]), power('calendar', 'Calendar', [['no', 'Not touch'], ['ask', 'Propose events']])),
    h('p', { class: 'hint' }, 'A power is a block in the workflow. No block, no power: the AI does not even get the tool. You approve each result.'));
  const drawGuards = () => show(guards, h('h2', null, 'The app always adds this'), h('div', { class: 'paper' }, adds), h('h2', { class: 'space' }, 'Guarded by the app'), h('p', { class: 'hint' }, 'An AI can forget a sentence. These limits are not a request to the AI, the app itself keeps them.'), h('ul', null, h('li', null, 'It cannot send, pay, invite or delete. That is not in the app at all'), isSelf(draft.flow) ? [draft.flow.some((s) => s.from === 'inbox') && h('li', null, 'Your emails stay as they are, also unread'), draft.flow.some((s) => s.type === 'do' && s.work !== 'answer') && [limit('max', 1, 10, 'At most', 'results each time'), isTimed(draft.flow) && limit('again', 0, 60, `Not the same ${draft.flow.some((s) => s.from === 'inbox') ? 'email' : 'person'} again within`, 'days')]] : [h('li', null, 'Numbers, limits and double entries are checked by the computer'), h('li', null, 'Nothing is saved before your OK')]));
  name.addEventListener('input', () => { draft.name = name.value; write(); }); about.addEventListener('input', () => { draft.about = about.value; write(); });
  const draw = () => {
    const list = draft.flow, self = isSelf(list), move = (i, by) => { [list[i], list[i + by]] = [list[i + by], list[i]]; open = i + by; draw(); };
    show(flow, list.map((s, i) => (open === i
      ? block(s, i, 'open', stepForm(s, list, i, draw, write), h('div', { class: 'actions' }, button('Ready', () => { open = -1; draw(); }, 'main small'), i > 1 && button('Up', () => move(i, -1), 'small'), i > 0 && i < list.length - 1 && button('Down', () => move(i, 1), 'small'), i > 0 && button('Remove', () => { list.splice(i, 1); open = -1; draw(); }, 'plain small danger-text')))
      : block(s, i, '', h('h3', null, s.text || 'Say what happens here'), h('p', null, explain(s, self)), !isOwn(draft) && s.how && s.rule !== 'words' && !(self && s.type === 'check') && h('p', { class: 'hint' }, s.how), button('Change', () => { open = i; lit = false; draw(); }, 'plain small')))));
    show(add, list.length < MAX_STEPS ? [h('p', null, 'Add a step'), h('div', { class: 'kinds' }, Object.entries(KINDS).filter(([k]) => k !== 'start').map(([k, x]) => h('button', { type: 'button', onclick: () => { list.push({ type: k, text: '' }); open = list.length - 1; draw(); flow.lastElementChild.querySelector('input').focus(); } }, h('strong', null, x.name), h('span', null, x.about))))] : h('p', { class: 'hint' }, `${MAX_STEPS} steps is the maximum. Is the job longer, make two agents of it.`));
    note.textContent = isOwn(draft) ? 'This is your own text. The workflow does not change it any more. It still sets when the agent starts, where it looks, what it may do, and exact checks.' : 'Your workflow writes this proposal. Is the workflow right, edit the text as you like.'; write(); drawPowers(); drawGuards();
    show(warn, wantsMail(now()) && h('div', { class: 'tip' }, h('p', null, h('strong', null, 'This agent waits until you paste something. '), 'It sounds as if it should read your mailbox itself.'), button('Let it read my mailbox', () => { draft.flow = useMailbox(now()).flow; open = -1; draw(); toast('Changed. Look at the steps, then save.'); }, 'main small')));
  };
  /** A step that is not right yet opens by itself, with the reason below. */
  const right = () => { try { return cleanFlow(draft.flow); } catch (e) { const n = /^Step (\d+)/.exec(e.message); if (n) { open = n[1] - 1; draw(); flow.children[open].scrollIntoView({ block: 'center' }); } throw new ApiError(e.message); } };
  const save = async (to = '') => { right(); const a = (await api(draft.id ? `/agents/${draft.id}` : '/agents', now(), draft.id ? 'PUT' : 'POST')).agent; draft = null; toast('Agent saved'); go(`agents/${to}${a.id}`); };
  show(tools, button('Save and edit the text', () => save('text-'), 'main small'));
  const copy = () => { const text = flowText({ ...now(), name: name.value.trim() || 'My agent', flow: right() }); copyBox(text); };
  const two = h('div', { class: 'two' }), tabs = h('div', { class: 'tabs' }), turn = (side) => { two.classList.toggle('show-paper', side === 'paper'); [...tabs.children].forEach((x, i) => x.setAttribute('aria-pressed', String((i === 1) === (side === 'paper')))); };
  tabs.append(...[['flow', 'Workflow'], ['paper', 'Skill text']].map(([side, text]) => h('button', { type: 'button', 'aria-pressed': String(side === 'flow'), onclick: () => turn(side) }, text)));
  two.append(h('div', { class: 'left' }, field('Name', name), field('What is its job?', about), warn, can, flow, add),
    h('aside', { class: 'right' }, h('h2', null, 'Skill of this agent (SKILL.md)'), note, tools, paper, guards));
  show(root, head(draft.id ? 'Change your agent' : 'Your workflow', 'Is this how the job goes? Change what is not right.', ['Agents', 'agents']),
    h('div', null, tabs, two,
      h('div', { class: 'actions sticky' }, button('Save agent', () => save(), 'main'), button('Copy my workflow', copy), draft.id && button('Delete', () => confirmBox('Delete this agent?', `"${draft.name}" is erased and cannot be brought back. Your lists stay.`, 'Delete agent', async () => { await api(`/agents/${draft.id}`, {}, 'DELETE'); draft = null; go('agents'); }), 'plain danger-text'))));
  draw();
}
/** The skill file, nicely readable. */
const paperOf = (a, lit = () => false) => instructionParts(a).map((p) => h('section', { class: lit(p) ? 'lit' : '' }, h('h3', null, p.head.replace(/^#+ /, '')), h('p', null, p.text)));
const skillBox = (a) => [h('h2', { class: 'space' }, 'Its skill file'), h('p', { class: 'hint' }, isOwn(a) ? 'Your own text. The agent follows it as you wrote it.' : 'Proposed by your workflow. Change the tone, the replies, the steps, anything.'), h('div', { class: 'actions' }, button('Edit the text', () => go(`agents/text-${a.id}`)), button('Download', () => saveFile('SKILL.md', skillFile(a), 'text/markdown'), 'plain')), h('details', null, h('summary', null, 'Read it'), h('div', { class: 'paper' }, isOwn(a) ? h('p', null, skillText(a)) : paperOf(a)))];
/** The skill file belongs to the owner. What is written here goes to the AI as it is. */
async function textPage(root, id) {
  const { agent: a } = await api(`/agents/${id}`), back = `agents/${id}`, area = h('textarea', { class: 'skill-text', 'aria-label': 'The skill file', spellcheck: 'false', maxlength: MAX_FILE });
  area.value = unsaved[id] ?? skillText(a); area.addEventListener('input', () => { unsaved[id] = area.value; });
  const keep = async (text, said) => { await api(`/agents/${id}`, withFile(a, text), 'PUT'); delete unsaved[id]; toast(said); go(back); };
  show(root, head('Skill file', 'This text is yours. Change anything: tone, replies, steps, headings. The agent gets it exactly as you write it.', [a.name, back]),
    h('div', { class: 'narrow' }, unsaved[id] !== undefined && h('p', { class: 'hint' }, 'These are your changes from before. They are not saved yet.'), area,
      h('details', { class: 'space' }, h('summary', null, 'What the app always adds'), h('div', { class: 'paper' }, h('p', null, appText(a))), h('p', { class: 'hint' }, 'When it starts, what it may do and the limits are switches, not words. So a wrong sentence, or a trick in an email, cannot give it more power. Change them with Change on its page.')),
      h('div', { class: 'actions sticky' }, button('Save text', () => { if (!area.value.trim()) throw new ApiError('The text is empty. Write what the agent must do.'); return keep(area.value, 'Saved. The agent follows this text now.'); }, 'main'), button('Cancel', () => { delete unsaved[id]; go(back); }, 'plain'),
        (isOwn(a) || unsaved[id] !== undefined) && button('Start again from the workflow', () => confirmBox('Start again from the workflow?', 'Your own text is replaced by the proposal of your workflow. Do you want to keep it, download it first.', 'Replace my text', () => keep('', 'The agent follows the proposal again.')), 'plain'))));
}
function saveFile(name, text, type) { const url = URL.createObjectURL(new Blob([text], { type })), l = h('a', { href: url, download: name }); document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); }
/** The whole workflow as text, to build it again somewhere else. */
function copyBox(text) {
  const box = h('textarea', { rows: 14, readonly: '', 'aria-label': 'Your workflow as text' }); box.value = text;
  dialog('Copy my workflow', [h('p', null, 'All steps and instructions as text. Give it to your IT team, use it to build the same in n8n, or paste it in another AI.'), h('p', { class: 'hint' }, 'It holds your instructions, not the texts you gave it.'), box], [button('Copy text', async () => { try { await navigator.clipboard.writeText(text); } catch { box.select(); throw new Error('Copying is blocked here. The text is selected, copy it yourself.'); } toast('Copied'); }, 'main')]);
}

// ---------- using ----------
async function usePage(root, id) {
  const { agent: a, runs } = await api(`/agents/${id}`), sample = EXAMPLES.find((e) => e.name === a.name)?.sample;
  if (isSelf(a.flow)) return selfPage(root, a, runs);
  const box = h('textarea', { class: 'give', rows: 10, 'aria-label': 'What you give' }), file = h('input', { type: 'file', accept: ACCEPT, hidden: true });
  const take = (f) => guard(async () => { toast('Reading the file'); const t = await readFile(f); box.value = (box.value ? box.value.trimEnd() + '\n\n' : '') + t; toast(`${f.name} is in the box`); });
  file.addEventListener('change', () => { if (file.files[0]) take(file.files[0]); file.value = ''; });
  box.addEventListener('dragover', (e) => e.preventDefault()); box.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); take(f); } });
  show(root, head(a.name, a.flow[0].ask, ['Agents', 'agents'], button('Change', () => { draft = copyOf(a); go('agents/build'); }, 'plain')),
    wantsMail(a) && h('div', { class: 'tip' }, h('p', null, h('strong', null, 'This agent waits until you paste something. '), 'It sounds as if it should read your mailbox itself.'), button('Let it read my mailbox', async () => { await api(`/agents/${id}`, useMailbox(a), 'PUT'); toast('Changed. Press Work now.'); usePage(root, id); }, 'main small')), box,
    h('div', { class: 'actions' }, button('Start', async () => { const { run } = await api(`/agents/${id}/run`, { text: box.value }); startNow = run.id; go(`agents/run-${run.id}`); }, 'main'), button('Add a file', () => file.click()), sample && button('Try an example', () => { box.value = sample; box.focus(); }), on('voice') && mic(box)), file,
    h('h2', { class: 'space' }, 'What will happen'), h('ol', { class: 'flow' }, a.flow.map((s, i) => block(s, i, '', h('h3', null, s.text), h('p', null, explain(s))))), skillBox(a));
}

/** An agent that gets its own information. With a set time: first a trial, then you let it work alone, like a new colleague. */
function selfPage(root, a, runs) {
  const timed = isTimed(a.flow), on = timed && a.state === 'on', again = () => usePage(root, a.id), n = (x, one, more) => `${x} ${x === 1 ? one : more}`;
  const work = async (b, practice) => { const old = b.textContent; b.textContent = practice ? 'Working on the example mails' : 'Looking at your mail'; try { go(`agents/run-${(await api(`/agents/${a.id}/work`, { practice })).id}`); } finally { b.textContent = old; } };
  const mail = a.flow.some((s) => s.from === 'waiting' || s.from === 'inbox');
  show(root, head(a.name, a.about, ['Agents', 'agents'], button('Change', () => { draft = copyOf(a); go('agents/build'); }, 'plain')),
    h('div', { class: 'narrow' }, h('div', { class: `prepared ${on ? 'on' : ''}` }, h('h2', null, on ? 'It works by itself' : timed ? 'Trial' : 'Ready'), h('p', null, on ? `It starts ${explain(a.flow[0]).replace('By itself, ', '')} You get a reminder when something is ready.` : timed ? 'Look at its work first. Is it good enough, let it work by itself.' : 'Press the button. It gets the information itself, you paste nothing.'),
        h('div', { class: 'actions' }, button('Work now', (b) => work(b, false), on ? '' : 'main'), mail && button('Practise with example mails', (b) => work(b, true)),
          timed && (on ? button('Stop it', async () => { await api(`/agents/${a.id}/on`, { on: false }, 'PUT'); toast(`${a.name} stopped`); again(); }, 'plain') : button('Let it work by itself', async () => { await api(`/agents/${a.id}/on`, { on: true }, 'PUT'); toast(`${a.name} works by itself now`); again(); }))), mail && h('p', { class: 'hint' }, `Work now looks at your own mail, connected in More, Connections. The example mails need no connection.${timed ? '' : ' Do you want it to start by itself? Choose a set time in the Start step.'}`)),
      runs.length > 0 && [h('h2', { class: 'space' }, 'What it did'), h('ul', { class: 'menu' }, runs.map((x) => h('li', null, h('button', { type: 'button', onclick: () => go(`agents/run-${x.id}`) }, h('strong', null, new Date(x.created_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), h('span', null, [mail && `Looked at ${n(x.found, 'mail', 'mails')}`, (x.made > 0 || !mail) && n(x.made, 'result', 'results'), x.trial && 'trial'].filter(Boolean).join(', '))))))],
      skillBox(a)));
}
const ago = (d) => (d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`);
/** The log of an agent that worked by itself: every mail it saw, what it did with it, and why. */
function logPage(root, r) {
  const x = r.results[0], a = r.agent_id, DID = { made: 'Prepared', left: 'Left out by the AI', app: 'Stopped by the app', none: 'No decision' }, order = ['made', 'none', 'left', 'app'], log = [...x.log].sort((p, q) => order.indexOf(p.did) - order.indexOf(q.did)), inbox = x.from === 'inbox', sorted = inbox && x.log.some((l) => ['action', 'info'].includes(l.did));
  /** The overview of an inbox: what needs you first, then the rest. */
  const part = (title, list, hint) => list.length > 0 && [h('h2', { class: 'space' }, title), hint && h('p', { class: 'hint' }, hint), h('ul', { class: 'worklog' }, list.map((l) => h('li', { class: l.did }, h('strong', null, `${l.name}: ${l.subject}`), h('span', { class: 'hint' }, `Received ${ago(l.days)}`), l.todo && h('p', null, h('b', null, l.todo)), l.why && h('p', null, l.why))))];
  const need = (l) => l.did === 'action' || l.did === 'made';
  show(root, head(r.name, [x.practice ? 'Practice with example mails. ' : x.trial ? 'A trial. ' : '', new Date(r.created_at).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })].join(''), [r.name, `agents/${a}`]),
    h('div', { class: 'narrow' }, h('div', { class: 'outcome' }, lines(x.text)), r.cards.length > 0 && [h('h2', { class: 'space' }, 'Ready for you'), cardList(r.cards)],
      sorted ? [part('Needs action', x.log.filter(need)), part('Not decided', x.log.filter((l) => ['none', 'app', ''].includes(l.did)), 'Look at these yourself.'), part('No action needed', x.log.filter((l) => l.did === 'info')), h('p', { class: 'hint' }, 'A wrong choice? Say more clearly in the skill file what action means for you, then let it work again.')]
        : log.length > 0 && [h('h2', { class: 'space' }, 'What it did, and why'), h('p', { class: 'hint' }, 'A wrong choice? Change the words in the skill file, then let it work again.'), h('ul', { class: 'worklog' }, log.map((l) => h('li', { class: l.did }, h('strong', null, `${l.name}: ${l.subject}`), h('span', { class: 'hint' }, `${inbox ? 'Received' : 'Sent'} ${ago(l.days)}`), h('p', null, h('b', null, DID[l.did]), l.why && `. ${l.why}`))))],
      h('div', { class: 'actions' }, r.state === 'done' && button('Done with this', async () => { await api(`/runs/${r.id}/close`, {}); go(`agents/${a}`); }, 'main'), button('Edit the skill file', () => go(`agents/text-${a}`)), button('Change the workflow', async () => { draft = copyOf((await api(`/agents/${a}`)).agent); go('agents/build'); }))));
}

async function runPage(root, id) {
  let { run: r } = await api(`/runs/${id}`);
  if (r.results[0]?.kind === 'self') return logPage(root, r);
  let busy = false, failed = '', editing = -1;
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
