# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Before you start

- For a bug or a small fix, open a pull request directly.
- For anything bigger (a new feature, a change to how the brief is built), open an issue first so we can agree on the approach.

## Project layout

| Path | What it is |
|---|---|
| `claude-plugin/voice-to-prompt/` | The Claude Code plugin: `hooks/register.tsx` (the pane and the model call), `hooks/register.test.tsx` (tests), `types/index.d.ts` (state types) |
| `web/index.html` | The web app, one file. Runs as a Claude artifact or self-hosted |
| `web/server.mjs` | Small server that relays the web app's requests to Claude with your API key |
| `.claude-plugin/marketplace.json` | Makes the repo installable with `/plugin install` |

## Running it locally

Plugin, from a checkout (no install needed):

```bash
claude --plugin-dir claude-plugin/voice-to-prompt
```

Web app:

```bash
npm install
```

```bash
ANTHROPIC_API_KEY=sk-ant-... npm start
```

Then open http://localhost:3000 in Chrome or Edge.

## Checks

Run both before opening a pull request that touches the plugin:

```bash
claude plugin validate claude-plugin/voice-to-prompt
```

```bash
claude plugin test claude-plugin/voice-to-prompt
```

## House rules

- **Keep the two `RULES` in sync.** The instructions sent to Claude live in `claude-plugin/voice-to-prompt/hooks/register.tsx` and in `web/index.html`. They describe the same behaviour: change both together.
- **Two rules that pull against each other, and both matter:** the brief adds no information the speaker didn't give, and it never copies their sentences (it condenses, dedupes and fixes mishearings). A change that improves one shouldn't break the other.
- **Bump the plugin's `version`** in `claude-plugin/voice-to-prompt/.claude-plugin/plugin.json` when the plugin changes, so installed copies update.
- **Interface text** lives in the `STR` (web) and `BUILT_IN` (plugin) tables. English, Spanish and Portuguese are built in; other languages are translated at run time.
- **Commit subject lines are 50 characters or less.**

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
