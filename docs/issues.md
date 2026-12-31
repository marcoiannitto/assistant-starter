# Issues
Updated: 2026-12-31

## Open
| # | What | Status |
|---|---|---|
| 1 | Install with the button on a new Cloudflare account | To test |
| 2 | Quality of the built-in models with real messages | First real result was weak with 11 words of input. Test again with v.0.3.0 |
| 3 | Real keys: Claude, ChatGPT, Kimi (so far only pretend answers) | To test |
| 4 | Voice and microphone on a real iPhone and Android phone | To test |
| 5 | Outlook and Google calendar links from company accounts | To test |
| 7 | WhatsApp and email buttons on real phones and company laptops | To test |
| 8 | Connections with a real Composio account, Gmail, Google Calendar and Outlook (so far only pretend ones) | To test first |
| 9 | Reminders on a real phone | To test |
| 6 | Computing time on the free plan | To measure |

| 10 | Agents with a real AI: reading facts, making a workflow from own words (so far only pretend answers) | To test first |
| 12 | Agents by themselves with a real mailbox and a real AI (so far pretend ones) | To test first |
| 13 | Outlook drafts are a new mail, not inside the conversation | Known |
| 14 | Writing events and drafts with a real Google and Outlook login | To test first |
| 11 | Two windows on the same run at the same moment can make a card twice | Known, small |

## Ideas
More places to look: meetings (Morning planner, Meeting prep). Read scans and photos. Second step at login (Face ID or fingerprint), locked downloads, a morning email, Zoom plugin.

## Releases
| Date | Version | What |
|---|---|---|
| 2026-12-29 | v.0.1.0 | First version: setup, chat, cards, tasks, day plan, skills, five AI brains, voice, calendar, notes |
| 2026-12-29 | v.0.2.0 | Skills work on what you give them: After a meeting, Answer an email, Weekly report. Files, Open in WhatsApp, Open in email. The morning brief waits for 5 tasks |
| 2026-12-29 | v.0.3.0 | Try an example, a hint for too little text, no vague tasks, clean answers, voice on from the start |
| 2026-12-29 | v.0.4.0 | Connections (Gmail, Google Calendar, Outlook), morning from three inputs, evening question, reminders |
| 2026-12-31 | v.1.0.0 | The backbone. The workflow proposes the skill file, then the owner edits it freely and the AI gets exactly that text. Start, powers, limits and exact checks stay outside the text |
| 2026-12-31 | v.0.9.0 | The skill file of an agent can be edited and downloaded, the workflow follows. Fix: in the chat the message bar covered the end of a long card, because it floated over the page. The messages now have their own scroll area |
| 2026-12-31 | v.0.8.0 | Events in the calendar and drafts in the mailbox, after the owner's button. Powers: a block in the workflow decides what an agent may do. Exercise in the manual |
| 2026-12-31 | v.0.7.0 | Agents read unread emails, start with a button, overview with what needs action. A workflow that would wait for a pasted text for ever is noticed. Chat says how to connect the mailbox |
| 2026-12-31 | v.0.6.1 | Fix: a finished login showed as not connected. The app read the status from a wrong field, and the pretend service in the tests had the same mistake. All calls compared with @composio/client 2.7.0 |
| 2026-12-30 | v.0.6.0 | A workflow becomes instructions, live next to the blocks. Agents that start by themselves, first one: Follow-up. Limits in code, practice mailbox, log with reasons |
| 2026-12-29 | v.0.5.0 | Agents: build a workflow in steps, run it, change one step, copy it as text. Lists, PDF files, new look (TechDel colours and font) |
