# Domain logic
Updated: 2026-12-31 (v.0.9.0)

## The agent
1. Instructions are made from the profile, the rules, the memory, the skills and the plugins that are on (`instructions()`; shown to the owner in More, What the AI is told).
2. The brain answers or asks for a tool. Reading tools run at once. Proposing tools make cards.
3. A mistake goes back to the AI as a sentence, so it can repair it.
4. Cards are stored as `waiting`. Only `saveCard` changes data.

## Cards
| Kind | Save does | Undo |
|---|---|---|
| `add_task` | new task, with the owner's edits | deletes it |
| `change_task` | only the fields that differ | puts the old values back |
| `delete_task` | hides the task | brings it back |
| `remember` | adds a line to the memory | removes it |
| `add_row` | one line in a list, with the owner's corrections | hides it |
| `add_event` | writes the event in Google Calendar or Outlook, nobody is invited | deletes it |
| `move_event` | new day or time, only events without other people | puts it back |
| `draft` (only with `box`) | saves a draft in the mailbox | deletes that draft |
| `draft` | nothing. Buttons open WhatsApp (`wa.me/?text=`) or the mail program (`mailto:`) with the text; a link over 1,800 characters copies the text instead | |

"May do alone" counts only for add, change and remember, in the chat, for a message of at most 800 characters, when no outside text was read. Never for deleting.

## Tasks
`title, detail, area (from the profile), priority, due, start, minutes, status`. A day and a start time together = fixed.

## Planning (`public/planner.js`)
- Order: late first, then by deadline and priority. High counts as two days earlier than Medium.
- Inside working hours, around lunch, meetings and fixed tasks, 10 minutes in between.
- At most 90 minutes on one stretch; a longer task is split. 7 days ahead.
- What does not fit is shown, never hidden. Two fixed things at once are shown.
- Made fresh every time, nothing is stored.

## Agents (workflows)
A straight line of 2 to 8 steps: `start`, `get`, `check`, `ask`, `do`. `cleanFlow` refuses what cannot work.

| Step | How it works |
|---|---|
| `get` | The AI must answer through a tool with one field per fact. Every value is looked up in the text (`inText`). Missing or not found = a doubt |
| `check` | `max, min, is, has, filled` in code (`checkRule`), `new` in the database (saved lines and waiting cards), `words` by the AI. No clear amount = not right. `stop` ends the run |
| `ask` | Every time, or only with a doubt or a failed check. The owner can correct the facts. A yes settles all earlier doubts |
| `do` | `list` makes a card without AI. `draft`, `tasks`, `answer` give the AI only the one tool it needs |

- The page asks for one step at a time (`POST /runs/:id/next`), so each result shows at once and the server does little.
- States: `running, asking, stopped, done, closed`.
- `redo` goes on from a changed step. Not possible after something from that part was saved.
- `propose` turns the owner's words into a workflow. It is not saved until the owner saves it.

### From workflow to instructions
**The skill file goes both ways.** `instructionText(a)` writes it, `readSkill(text, a)` reads an edited one back and gives `{agent, notes}`.
| Changed in the text | What happens |
|---|---|
| Name, job, title of a step | Goes to its field |
| The owner's instruction in a step | Goes to `how` of the block |
| Other words of a step | Kept as `own` on the step, used in place of the automatic text |
| My own rules, and headings the owner made up | Kept as `notes` on the Start step, given to the AI in every run |
| Start, Ask, checks by the computer, lists, What you may do, Always | Not taken over. The app does these by itself, `notes` tells the owner where to change them |
| A step that is gone or new | Not taken over. Steps are added and removed in the workflow |

`instructionParts` in `public/flow.js` turns the steps into text. Each part knows its step, so the page can light up the line. An agent that starts by itself gets exactly this text, then the information of the day between `<given>` marks. An agent that starts with a text gets it step by step.

### Powers
`powers(flow)` reads them from the blocks, `setPower` adds or removes the block. The server gives the AI only the tools of the blocks that are there. The instructions name what it may and may not do.
| Power | Block | What happens |
|---|---|---|
| Emails: write, show me | `do` with `draft` | text on a card |
| Emails: save in my drafts | `draft` with `box` | after the button, a draft in the mailbox |
| Calendar | `do` with `event` | after the button, an event |

- Events: a real day and time or no event. Not in the past, not over midnight. An overlap is shown on the card.
- The key of a Google event comes from the card, so it cannot be made twice.
- In practice (`practice`) cards can be saved, but nothing leaves the app.

### Agents that get their own information (`start.when = 'time'` or `'press'`)
`press` = only with the button, no schedule, remembers nobody. `isSelf` = both, `isTimed` = only `time`.

**Inbox** (`get.from = 'inbox'`): newest unread mails, at most `count` (1 to 15). With a summary or tasks the AI must give every mail a place with `sort_mails` (`action` or `info`), otherwise it uses `leave_out`. For the inbox the app remembers the mail, not the person. One agent looks in one place for mails.

**No dead ends:** `wantsMail` sees a workflow about the own mailbox that waits for a pasted text. `useMailbox` turns it around. Used on the page (one button) and in `propose`, so it is not left to the AI.

**Second chance:** mails without a decision go back to the AI once. What it still forgets is shown as "Not decided".

| Rule | Where |
|---|---|
| Who did not answer: my mail is the last one, older than `wait` days, no machines, no invitations | `unanswered` in `src/connect.js` |
| Not the same person within `again` days: the AI does not see them | `workOnce`, table `handled` |
| One draft for each person, at most `max` results | tool `write_draft` in `src/selfrun.js` |
| The address comes from the mailbox | same tool |
| Every mail gets a line in the log: `made`, `left` (by the AI), `app` (by a limit), `none` (the AI said nothing) | `results[0].log` of the run |

- A trial (**Work now**, **Practise**) remembers nobody. Practice uses `PRACTICE`, with one trick mail on purpose.
- Starts from its hour up to 3 hours later, once a day. One more try after a problem, then the owner is told.
- Nothing made and nothing to say: the run is closed at once and does not disturb.

## Skills
`name, about (when to use), ask (what the owner gives), steps, days, hour`.
- **Use** runs it on the given text (at most 100,000 characters). The text is marked as information, is not stored, and all cards wait for the owner. The result goes to `prepared`.
- With `ask`, input is needed and the skill cannot have an hour.
- Without `ask`, it can run at an hour on its days, up to 3 hours later if it failed.
- The starter skills give no report when there are no tasks. The morning brief runs by itself only with 5 or more open tasks.
- Copies installed before v.0.2.0 keep their old skills.

## Morning and evening
- **Morning brief** = plan (own tasks and meetings) + new mails of the last 3 days (at most 12; Gmail without advertising, social and forums). Mails seen once are not given again (`mail_seen`, last 200). Everything it proposes waits for the owner. If mail or calendar fails, the rest still runs and Today shows why.
- With a connection it runs every working day; without one it waits for 5 open tasks.
- **Evening question**: working days, from the end of the day or the owner's hour (`evening_hour`), until answered (`evening_done`). Tasks without a day get the next working day.
- Reminders: morning when the brief is ready, evening once (`evening_asked`). The timer runs at 5 past the hour.

## Quality rules in the code
- `notVague` (`src/tools.js`) refuses tasks like "Prepare the items"; the AI has to do better or leave it out.
- `tidy` (`src/agent.js`) takes emojis and long dashes out of answers. Drafts are not touched.
- After a meeting: under 15 words the app asks for more first.
- Starter steps are improved with a new version only when the owner did not change them (`refresh` in `src/skills.js`).
- A plugin with `start: true` is on from the start (voice).

## The exam for a brain
Does it answer, does it call the tool, is "this Friday at 3 in the afternoon" the right day and time.
