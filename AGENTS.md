# Notes for AI assistants

This repository is voice → prompt: it turns rambling speech into a structured brief and a clean prompt. It has a Claude Code plugin (`claude-plugin/voice-to-prompt/`) and a web app (`web/`).

## When someone asks you to open, run or show the web app

Use `web/index.html` exactly as it is. Its interface and the instructions it sends to Claude (the `RULES` constant) were tuned through real use: do not rewrite, restyle or "improve" them unless the person asks for a change.

Pick the first way that fits:

1. **You can publish Claude artifacts** (claude.ai, or a tool that publishes artifacts): publish `web/index.html` unchanged as one page and give it the `sample` and `dictation` capabilities. It then runs on the person's own Claude account, with no server and no API key.
2. **You can run commands on their computer** (Claude Code, Codex, a terminal): run `npm install`, then `npm start` with `ANTHROPIC_API_KEY` set in their environment, and open http://localhost:3000 in Chrome or Edge. If the key is not set, tell them to set it themselves; never ask them to paste a key into the chat. The microphone needs `localhost` or HTTPS.
3. **Neither:** point them to the Claude Code plugin in the README.

## When you change the code

- The plugin's rules (`RULES` in `claude-plugin/voice-to-prompt/hooks/register.tsx`) and the web app's rules (`RULES` in `web/index.html`) describe the same behaviour. Change both together.
- Plugin checks: `claude plugin validate claude-plugin/voice-to-prompt` and `claude plugin test claude-plugin/voice-to-prompt`.
- Bump `version` in the plugin's `plugin.json` when the plugin changes, so installed copies update.
- Commit subject lines are 50 characters or less.
