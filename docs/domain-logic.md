# Domain logic
Updated: 2026-12-29 (v.0.3.0)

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

## Skills
`name, about (when to use), ask (what the owner gives), steps, days, hour`.
- **Use** runs it on the given text (at most 100,000 characters). The text is marked as information, is not stored, and all cards wait for the owner. The result goes to `prepared`.
- With `ask`, input is needed and the skill cannot have an hour.
- Without `ask`, it can run at an hour on its days, up to 3 hours later if it failed.
- The starter skills give no report when there are no tasks. The morning brief runs by itself only with 5 or more open tasks.
- Copies installed before v.0.2.0 keep their old skills.

## Quality rules in the code
- `notVague` (`src/tools.js`) refuses tasks like "Prepare the items"; the AI has to do better or leave it out.
- `tidy` (`src/agent.js`) takes emojis and long dashes out of answers. Drafts are not touched.
- After a meeting: under 15 words the app asks for more first.
- Starter steps are improved with a new version only when the owner did not change them (`refresh` in `src/skills.js`).
- A plugin with `start: true` is on from the start (voice).

## The exam for a brain
Does it answer, does it call the tool, is "this Friday at 3 in the afternoon" the right day and time.
