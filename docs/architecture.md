# Architecture
Updated: 2026-12-29 (v.0.8.0)

One Cloudflare Worker (plain JavaScript, no framework, no build step), one D1 database, Workers AI, static files in `public/`. One timer, four times an hour. One secret: `APP_PASSWORD`.

## Files
| File | What |
|---|---|
| `src/index.js` | All addresses, and the timer |
| `src/agent.js` | The instructions and the loop: think, use a tool, look, go on (at most 7 steps) |
| `src/brain.js` | The only file that talks to an AI. Four dialects: Anthropic, OpenAI Responses, chat completions, Workers AI |
| `src/tools.js` | What the assistant can do |
| `src/cards.js` | Proposals: save, skip, undo |
| `src/tasks.js`, `src/profile.js`, `src/skills.js` | Checks and saving of tasks, the owner, skills |
| `src/flows.js` | Agents that start with a text: runs one step of a workflow per request |
| `src/selfrun.js` | Agents that get their own information, by button or by themselves: the limits, the log, the schedule |
| `public/flow.js` | What a workflow is: allowed steps, exact rules, text to copy, examples. Used by the browser and the server |
| `public/pdf/` | pdf.js 6.5.438 by Mozilla (Apache 2.0), reads PDF files in the browser. Loads only when needed |
| `src/events.js` | Events: the tools that make a card, and the check of day and time |
| `src/write.js` | The only file that writes in Google and Microsoft: events and drafts. Used only by `src/cards.js` |
| `src/connect.js` | Mail and calendar through Composio. The only file that talks to it. GET only |
| `src/push.js`, `public/sw.js` | Reminders (Web Push, signed with the app's own key, without content) |
| `src/plugins/*` | One file per plugin: `id, name, about, prompt, tools, routes` |
| `src/auth.js` | Password, sessions, locking of keys |
| `src/db.js` | Tables. Made at first start from `STEPS` |
| `public/planner.js` | Plans the day. Used by the browser and the server |
| `public/ics.js` | Reads calendar files, in the browser |
| `public/files.js` | Reads text, transcript, Word and PDF files, in the browser |
| `public/*.js` | One file per page |
| `tests/` | `npm test`. Pretend AI and a database in memory |

## Database
`tasks`, `messages`, `cards`, `prepared`, `skills`, `notes`, `events` (copy of the calendar), `usage` (AI calls per day), `sessions`, `login_fails`, `settings` (key and value: profile, brain, plugins, locked keys and links, daily_limit, schema).

New columns since v.0.2.0: `skills.ask` (what the owner gives, empty = nothing), `prepared.steps` (tools used).

`events.source` (v.0.4.0): `googlecalendar`, `outlook`, or empty for the calendar by link.

Since v.0.5.0: `agents` (name, about, flow as JSON), `runs` (one use of an agent: copy of the flow, input, at, state, results), `list_rows` (lists filled by agents). `runs` are not in the download; the input is erased at "Done with this", the run after 30 days.

Since v.0.6.0: `agents.state` (`on` = works by itself), `agents.last_run` (the day; with `!` = failed once), `handled` (agent, person, moment). Not in the download.

**Timer** (`wrangler.jsonc`): 5, 20, 35 and 50 past the hour in one trigger. 5 = `runDue` (skills, reminders, cleaning). The others = `runAgents`, one agent each, because one call of the free plan allows 50 requests to outside.

## Connections
1. The owner's own Composio project key is stored locked (`hub_key`). A session (`hub_session`) is made with `POST /tool_router/session`.
2. Connect button: `POST .../link` gives the login page. Only `https://*.composio.dev` is opened. It comes back to `/?back=connect`.
3. Reading: `POST .../proxy_execute` with `method: GET` to fixed addresses of Gmail, Google Calendar and Microsoft Graph.
4. `connected` in `settings` remembers what is logged in. It is refreshed when the Connections page opens.
5. For tests, `HUB_URL` replaces the address of the service.

## Addresses
All under `/api`, all JSON, all behind the login except `/hello` and `/login`. See `routes` in `src/index.js`. Plugin addresses only exist while the plugin is on.

## Security
| Topic | How |
|---|---|
| Login | One password, at least 12 characters, a secret at Cloudflare. 5 wrong tries per address in 15 minutes |
| Session | Random token in an HttpOnly cookie. Only a fingerprint is stored. 30 days without use = out. New password = everybody out |
| Keys and calendar links | AES-GCM, key made from the password. Never sent to the browser |
| Other websites | Writes with a foreign Origin are refused. Strict Content-Security-Policy, no frames |
| Proposals | The AI cannot write. Deleting, background work and text from outside always wait for the owner |
| Not there yet | Face ID or fingerprint as a second step, locked downloads, an outside security test |

## Limits of the free plan
- About 10 ms of computing per request: planning a day and reading calendars happen in the browser. Waiting for the AI does not count.
- 50 database questions and 50 calls to other services per request. One morning needs about 30 and 25.
- 5 timers per Cloudflare account. This app uses 1.
- Workers AI: 10,000 neurons a day, shared by the built-in brain and voice.
