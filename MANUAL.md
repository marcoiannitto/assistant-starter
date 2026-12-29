# Manual

## The first ten minutes
1. **Answer the four questions.** The better it knows you, the better it works. No secrets and no confidential names.
2. **Choose the AI brain.** Start with **Built-in**. Press **Test it**, then **Use this brain**.
3. **Go to Chat** and tell it what you have to do this week, as you would tell a colleague.
4. **Check the yellow cards.** Yellow means: it waits for you. Save, change or skip.
5. **Open Today.** Your tasks now have a place in your day.

## Every day
- **Morning:** read the brief under Today. It is prepared before you start.
- **During the day:** throw everything into the chat. Tick off what is done.
- **After a meeting:** open your notes and press **Turn into actions**.
- **Friday:** run the skill **Weekly review**.

## Give it freedom, step by step
In **More, What it may do alone** you decide. At the start it asks before every change. When you trust it with new tasks, switch that on. It always asks before it deletes, and it asks for everything that comes from somebody else's text.

In **More, What the AI is told** you read every word it is told about you.

## Write a skill
A skill is a job in plain words. Think of something you do every week that follows the same steps.

1. **Name:** Client follow-up
2. **When should it be used?** Use when I finished a client meeting
3. **Steps:** what to look at, what to make, how it should look

> 1. Ask me what we agreed, if I did not say it.
> 2. Write a thank-you email with the agreed points, at most 100 words.
> 3. Propose a task to check in one week.

Run it, look at the result, improve the steps. Two or three rounds make a good skill. Give it an hour, and it runs by itself.

## Plugins (More, Plugins)
| Plugin | What it does | Good to know |
|---|---|---|
| Voice | Speak instead of typing | Uses the free daily allowance of Cloudflare. The recording is not stored |
| Calendar | Shows your meetings and plans around them | Read only. It needs the private link of your calendar. Your company may not allow this, so ask first |
| Meeting notes | Notes become tasks | Paste, type or speak |

The calendar is read again when you open the app, not in between.

## The AI brain, and what it costs
| Brain | Account | Cost |
|---|---|---|
| Built-in | None | Free daily allowance. When it is used up, it stops until 00:00 UTC |
| Claude, ChatGPT, Kimi | Your own, with a key | You pay the provider for what you use |
| Private | Ask your IT team | Depends on your company |

A subscription to the Claude or ChatGPT app is usually not the same as credit for a key. Put a small amount on the account and **switch automatic top-up off**. When the credit is gone, the assistant stops and nothing else happens. You can also set your own limit of AI calls a day in the app.

**Always press Test it** before you switch. The app gives every brain the same small exam.

## What to put in, and what not
- Your messages, tasks and notes go to the AI you chose. Choose one that your company accepts.
- Never put in passwords, bank details, health data or confidential client data.
- It can be wrong. Read before you save, and check names, dates and numbers.

## Keep it safe
- Whoever has your password has your assistant. Do not share it and do not use it anywhere else.
- **More, My data:** download everything once a month. The file is not locked, so keep it in a safe place.
- **More, Devices:** log out devices you no longer use.

## Make it your own
Your copy at GitHub is normal code, and Claude can change it for you.

1. In Claude, connect GitHub and choose your copy (the repository with the name you chose).
2. Say what you want, one thing at a time. For example:
   - "Make the main colour dark green."
   - "Add a plugin that keeps a list of books I want to read."
   - "Add a field for the client to every task."
3. Ask it: "Run the tests, and tell me in one line what could go wrong."
4. When you accept the change, Cloudflare installs it by itself in a few minutes.

**Get improvements from the original:** ask Claude "Compare my copy with github.com/marcoiannitto/assistant-starter. Show me what is new, security first, and bring in what I choose. Keep my own changes."

**Go back:** in Cloudflare, open your assistant, Deployments, and choose the version before.

## When something does not work
| What you see | What to do |
|---|---|
| "One thing is missing: a password" | The password is missing or too short. The page tells you where to set it |
| "Wrong password" and you forgot it | Cloudflare, your assistant, Settings, Variables and secrets, give `APP_PASSWORD` a new value. Then paste your AI key and calendar link again |
| "Did not accept the key" | Make a new key at the provider and paste it in More, AI brain |
| "No credit left" | Top up at the provider, or switch to Built-in |
| "Free AI allowance is used up" | Wait until 00:00 UTC, or choose another brain |
| It answers but makes no tasks | Press Test it. If "can use your tools" fails, choose another model |
| The calendar link does not open | Copy it again. Some companies block it |
| The microphone does nothing | Allow the microphone for this site in your browser |

## Stop using it
Download your data first. Then delete the assistant and its database in Cloudflare, and your copy at GitHub. Nothing else is left.
