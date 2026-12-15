# voice → prompt

**From brain dump to clean prompt.**

When you think out loud, ideas don't come out in order. You repeat yourself, change your mind halfway, go back to something you said two minutes ago, and the transcription mishears half of it. Sending that raw transcript to an AI passes the mess along.

voice → prompt keeps your words exactly as you said them, and beside them builds what you *mean*: a structured brief and a clean prompt, updated live as you talk.

<p align="center">
  <a href="docs/demo.mp4"><img src="docs/demo-poster.png" width="360" alt="Demo video: xQc dictates a rambling prompt to Claude while voice → prompt turns it into a clean one"></a>
</p>

<p align="center"><sub>▶ <a href="docs/demo.mp4">Watch the 1-minute demo</a>: xQc dictating a prompt to Claude live on stream, and what voice → prompt makes of it. The panel is recreated from his words. Clip: xQc.</sub></p>

## What it does

- **Keeps your words.** The raw transcript is never rewritten. You can always go back to it.
- **Handles changes of mind.** "Native app… no wait, a web app is fine" becomes one point marked *changed*, with the old version struck through. Abandoned ideas are marked *dropped* instead of disappearing.
- **Removes the noise.** Filler, repetition, false starts and mic checks are dropped, and obvious mishearings are fixed. Each fact appears once.
- **Adds nothing.** It condenses what you said, but never invents features, context or requests you didn't make.
- **Asks what's missing.** Real gaps become open questions. Answer one by voice and the brief updates.
- **Lets you fix it.** Correct any point by voice, or by typing.
- **Shows colors.** "A navy background" shows up in navy with a swatch, and the prompt carries the hex code, so you can check the shade before you send it.
- **Speaks your language.** The interface starts in your system's or browser's language and follows the one you speak. English, Spanish and Portuguese are built in; any other language is translated once by Claude and kept.

## Two ways to use it

### 1. Claude Code plugin

A pane beside the chat. Dictate or type in the normal prompt box, pause for a second, and the brief appears. **Use this prompt** replaces your ramble with the clean version, **Back to original** puts your exact words back, and **Copy** copies it.

Install it from a Claude Code terminal session:

```
/plugin install voice-to-prompt --marketplace BecerraIgnacio/voice-to-prompt
```

Or from a shell:

```bash
claude plugin install voice-to-prompt --marketplace BecerraIgnacio/voice-to-prompt
```

In the Claude desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `BecerraIgnacio/voice-to-prompt`, then **Add plugin**.

Then:

- For voice, turn on Claude Code's dictation with `/voice`, and set the dictation language in `/config`.
- If you close the pane, `/voice-to-prompt` opens it again.
- **Fix** (✎) next to a point, or **Answer** next to an open question, adds a marker to the prompt box. Dictate after it and the brief updates.
- Sending a prompt starts the next idea fresh.

Each update is one call to Claude Haiku, counted in your Claude Code usage.

### 2. Web app

The two-column page in the demo video above: what you said on the left, linked sentence by sentence to what you mean on the right. Hover a point to see where you said it.

Run it yourself with an [Anthropic API key](https://console.anthropic.com/):

```bash
git clone https://github.com/BecerraIgnacio/voice-to-prompt && cd voice-to-prompt && npm install
```

```bash
ANTHROPIC_API_KEY=sk-ant-... npm start
```

Open http://localhost:3000 in Chrome or Edge. Speech recognition uses the browser's built-in engine; you can also type, or press **▶ Demo** to replay a scripted ramble. The microphone needs `localhost` or HTTPS.

#### Or ask your AI assistant

Paste this into Claude (or Codex, or another assistant that can run code or publish pages):

```
Open the web app from https://github.com/BecerraIgnacio/voice-to-prompt for me. Follow the repo's AGENTS.md.
```

[`AGENTS.md`](AGENTS.md) tells the assistant how to run it without changing anything. On claude.ai it can publish the page as an artifact that runs on your own Claude account, with Claude's dictation, no server and no API key. On your computer it runs the local server with your API key.

## How it works

```
voice → transcript → Claude Haiku → structured brief + clean prompt
```

1. Your speech becomes text: Claude Code's dictation, the browser's speech recognition, or Claude's dictation on claude.ai.
2. After a short pause, the whole transcript goes to Claude Haiku, together with the previous brief so that point ids stay stable.
3. Haiku returns JSON: a title, a goal, sections of points (each *current*, *changed* or *dropped*), open questions, colors and the final prompt.
4. The interface shows what changed since the last update.

The instructions Haiku follows are written out in full in [`register.tsx`](claude-plugin/voice-to-prompt/hooks/register.tsx) and [`web/index.html`](web/index.html). Read them and change them to taste.

## Project layout

```
claude-plugin/voice-to-prompt/   Claude Code plugin (hooks module, types, tests)
.claude-plugin/marketplace.json  makes this repo installable with /plugin install
web/index.html                   web app (self-hosted, or as a Claude artifact)
web/server.mjs                   small server that relays to Claude with your API key
AGENTS.md                        how AI assistants should run and change this repo
CONTRIBUTING.md                  how to run, check and contribute
```


## Roadmap

- [ ] Desktop app with a global shortcut, to use it with any tool (Codex, Cursor, ChatGPT…)
- [ ] Choose the model (Haiku for speed, Sonnet for the final prompt)
- [ ] Output formats: coding-agent prompt, spec, email, task list
- [ ] A timeline that replays how the idea changed

## Contributing

Bug reports, ideas and pull requests are welcome. Small fixes can go straight to a pull request; for anything bigger, [open an issue](https://github.com/BecerraIgnacio/voice-to-prompt/issues) first. [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to run the project, the checks, and the few house rules.

## License

[MIT](LICENSE) © Ignacio Becerra
