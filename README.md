# Skills Flow Panel

**See where you are in [Matt Pocock's skills](https://github.com/mattpocock/skills) flow, and what to run next.**

An add-on that builds on Matt's skills for Claude Code. All credit for the skills and the flow goes to Matt.
*Unofficial: not affiliated with or endorsed by Matt Pocock.*

![A cleared chat, then /flow shows the current step, Next fills the prompt, and the panel follows along to Review](docs/demo.gif)

```
/plugin install skills-flow-panel --marketplace Jpatching/skills-flow-panel
```

You also need [Matt's skills](https://github.com/mattpocock/skills#installation-30-second-setup). Then type `/flow`.

## What it does

- **Shows your place.** Each step lights up when its skill starts, whether you type it or Claude calls it.
- **Remembers it.** Your place is kept per branch, so it survives `/clear` and new chats.
- **Answers in text too.** Where nothing can draw a panel, as in some cloud sessions, `/flow` replies with the same steps in words.
- **Suggests the next skill.** Click Next and the command is in your prompt. Nothing runs until you press Enter.

`✓` the skill was started · `●` you are here · `–` skipped · `○` still to come. Wrong step? Click the right one.

## What it reads

Your installed copy of Matt's `ask-matt` skill, for the order of the steps, and git, for the branch. In a cloud session it also
reads your plugins' names, to find Matt's. It sends nothing anywhere.

## In cloud sessions

Add the panel and Matt's skills at [claude.ai/customize/plugins](https://claude.ai/customize/plugins), then start a new session.
Your place is kept on that session's machine, so a new cloud session starts from the beginning. Click the step you're on, or just run the next skill.

## Tried it? Say how it went

Automated tests pass on Windows, Mac and Linux. By hand, it has only been used in a Windows terminal so far, with Claude Code 2.1.357.

**On Mac or Linux?** [Say how it looks](https://github.com/Jpatching/skills-flow-panel/issues/3). "It works" is just as useful as a bug.

If it helps you keep your place, a star helps other people find it.

MIT © Jpatching
