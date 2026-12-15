# voice → prompt

Speak messily, read it structured.

When you think out loud, ideas don't come out in order. You ramble, change your mind halfway, go back to something from two minutes ago. Using that raw transcript as a prompt passes the mess along.

This prototype keeps both versions side by side, live:

- **Left: what you said.** The full transcript, word for word, never rewritten. Numbered segments, live (interim) words in grey.
- **Right: what you mean.** Claude Haiku's structured version: a title, the goal, grouped points, open questions, and a prompt you can copy.

![screenshot](docs/screenshot.png)

## How the two sides stay connected

Every structured point cites the transcript segments it came from. Hover a point to highlight where you said it; hover a sentence to highlight what it became.

Changes of mind stay visible instead of disappearing:

| You say | The right side shows |
|---|---|
| "it should be a native mobile app" … "actually no, a web app is fine" | one point, marked **changed**, with the old version struck through |
| "a leaderboard" … "forget the leaderboard" | the point marked **dropped**, its source sentences faded on the left |
| "going back to the routes, they should also…" | the detail merged into the earlier routes point |
| "not sure yet if…" | listed under **Still open** |

The copyable prompt only includes what you currently mean.

## Pipeline

```
mic ──► browser speech recognition ──► transcript segments ──► /api/structure ──► Claude Haiku 5.5 ──► structured JSON ──► UI
```

- **Transcription:** the browser's Web Speech API (Chrome, Edge, Safari). Free, streams interim words, no setup. You can also type sentences.
- **Structuring:** after each finished sentence (with a 0.5 s pause so bursts get batched), the full transcript and the previous structure go to `claude-haiku-5-5`. It returns a new structure through structured outputs (`output_config.format`, a Zod schema), so the JSON always matches the schema. Point ids stay stable between calls, which lets the UI show what changed.
- At most one request runs at a time. Anything said meanwhile is sent in the next request.

## Run it

```bash
npm install
```

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

```bash
npm start
```

Open http://localhost:3000 in Chrome, press **Start talking**, and allow microphone access. Press **▶ Demo** to replay a scripted ramble without a mic.

Settings (environment variables): `PORT` (default 3000), `MODEL` (default `claude-haiku-5-5`).

## Files

- `server.mjs`: static server plus `POST /api/structure` (the schema and the system prompt are here)
- `public/index.html`: the whole UI: speech recognition, the two panes, hover linking, demo

## Claude Code plugin

The same idea as a pane beside the chat in Claude Code (terminal, desktop app, VS Code).

You dictate or type in the normal prompt box. After a short pause, the pane shows:

- **What you said**: your words, untouched.
- **What you mean**: Haiku's structured version, with changes of mind (changed / dropped), colors as swatches, and open questions.
- **Use this prompt** puts the clean prompt in the box. **Back to original** puts your exact words back. **Copy** copies the prompt.
- **Fix** next to a point, or **Answer** next to an open question, adds a marker to the box. Dictate after it and the structure updates.

Sending a prompt starts the next idea fresh. Each update is one Haiku call, counted in the session's usage.

### Install

At the prompt of a Claude Code terminal session:

```
/plugin install voice-to-prompt --marketplace BecerraIgnacio/voice-to-prompt
```

From a shell:

```bash
claude plugin install voice-to-prompt --marketplace BecerraIgnacio/voice-to-prompt
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `BecerraIgnacio/voice-to-prompt`, then Add plugin.

If the pane is closed, `/voice-to-prompt` opens it again. The code is in `claude-plugin/voice-to-prompt/`.

## Ideas for next steps

- Swap Web Speech for a streaming STT API (Deepgram, AssemblyAI, Whisper) for better accuracy, other languages, and Firefox
- Stream partial JSON so the right side fills in while Haiku is still writing
- Send only the new segments plus the previous structure, so long sessions stay fast and cheap
- A timeline scrubber that replays how the structure evolved
- Click a point to edit it, or say "remove that" and have it apply
