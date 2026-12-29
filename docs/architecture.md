# Architecture
Updated: 2026-12-29 (v.0.2.0)

One Cloudflare Worker (plain JavaScript, no framework, no build step), one D1 database, Workers AI, static files in `public/`. One hourly timer. One secret: `APP_PASSWORD`.

## Files
| File | What |
|---|---|
| `src/index.js` | All addresses, and the timer |
| `src/agent.js` | The instructions and the loop: think, use a tool, look, go on (at most 7 steps) |
| `src/brain.js` | The only file that talks to an AI. Four dialects: Anthropic, OpenAI Responses, chat completions, Workers AI |
| `src/tools.js` | What the assistant can do |
| `src/cards.js` | Proposals: save, skip, undo |
| `src/tasks.js`, `src/profile.js`, `src/skills.js` | Checks and saving of tasks, the owner, skills |
| `src/plugins/*` | One file per plugin: `id, name, about, prompt, tools, routes` |
| `src/auth.js` | Password, sessions, locking of keys |
| `src/db.js` | Tables. Made at first start from `STEPS` |
| `public/planner.js` | Plans the day. Used by the browser and the server |
| `public/ics.js` | Reads calendar files, in the browser |
| `public/files.js` | Reads text, transcript and Word files, in the browser |
| `public/*.js` | One file per page |
| `tests/` | `npm test`. Pretend AI and a database in memory |

## Database
`tasks`, `messages`, `cards`, `prepared`, `skills`, `notes`, `events` (copy of the calendar), `usage` (AI calls per day), `sessions`, `login_fails`, `settings` (key and value: profile, brain, plugins, locked keys and links, daily_limit, schema).

New columns since v.0.2.0: `skills.ask` (what the owner gives, empty = nothing), `prepared.steps` (tools used).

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
- 5 timers per Cloudflare account. This app uses 1.
- Workers AI: 10,000 neurons a day, shared by the built-in brain and voice.
