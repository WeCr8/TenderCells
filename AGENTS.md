# AGENTS.md

Instructions for coding agents (Codex and others) working in this repo.

- **Conventions and product context:** read [`.claude/CLAUDE.md`](.claude/CLAUDE.md). It covers the product, the safety rules (E-STOP, confirm dialogs, chickens before robots), the UI colour tokens and the MQTT topics.
- **Current state and next steps:** read [`docs/HANDOFF.md`](docs/HANDOFF.md). It covers what shipped, the per-app checks to run before a PR, and the open threads.
- **Workflow:** branch, run the app's checks from `docs/HANDOFF.md`, open a PR to `main`, and merge when CI is green. A merge to `main` deploys to Firebase Hosting.
- **Never:** commit secrets or device credentials, send motion commands through Firebase, move a robot without its interlocks, or label simulated data as live.

## WeCr8 Memory (project memory)
Zach's local, capi.dev-compatible memory API holds this project's context, decisions and his Obsidian notes. It is Tailscale-only (http://100.91.58.31:8797).
- Before answering questions about this project's history, decisions or setup, search it: MCP tool `memory_search` (server `wecr8-memory`), or `mem search "question" --project tendercells`.
- After meaningful work, save 1-2 durable, non-secret facts: `mem add "..." --project jarvis --category decision`.
- Never commit, print or log a key. Keys live outside the repo (`~/memory-api/data/keys/<project>.key` on the Mac). Don't forget or edit memories unless Zach asks.
- Reference: `~/memory-api/AGENT-USAGE.md`
