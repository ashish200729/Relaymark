# Relaymark

A take-home assignment: design, build and deploy a product so that Riya, an engineer at a small online store, never loses a webhook event again.

`BRIEF.md` is the full assignment, word for word. Read it before making product, design or architecture decisions.

This file starts small on purpose. Add a rule only when we have made a decision or hit a mistake worth remembering.

## Layout

```
apps/web/          the interface Riya uses
apps/api/          receives events and serves the web app
  src/routes/      HTTP endpoints, kept thin
  src/services/    the logic behind them
  src/plugins/     server setup shared by routes, such as error handling
  src/demo/        sample events and the test receiver (succeed, fail, slow)
apps/worker/       delivers events to each app and retries failures
packages/db/       schema, migrations and every query; also the delivery queue (no Redis)
packages/shared/   types and validation used by more than one app
scripts/           seed data, load test, session export
ai/                sessions, PROMPTS.md and the Paxel report
```

Add a folder or package only when code needs it.

## Commands

`pnpm dev` runs everything. Before saying work is done, run `pnpm lint`, `pnpm typecheck` and `pnpm test`.

- The API and worker run as TypeScript directly in Node, with no build step. Imports need the `.ts` extension, and enums are not allowed.
- After changing `packages/db/src/schema.ts`, run `pnpm db:generate --name <change>`. Never edit a migration that has been committed.
- The project's Postgres is on port 5433, so it does not clash with one already on 5432.

## Rules

- A smaller product that works end to end beats a larger one that half works. Suggest cuts, and say why.
- Work only inside this folder. Sessions started elsewhere are missed by both the export and Paxel.
- `PRODUCT.md`, `ARCHITECTURE.md` and the notes in `ai/PROMPTS.md` must be in the author's own words. Offer facts, questions and feedback; do not write them.
- Use made-up data only. Never commit secrets; they go in `.env.local`.
- Keep commits small and real. Never squash or rewrite history.

## AI sessions

- Never delete or tidy the originals in `~/.claude/projects` or `~/.codex/sessions`.
- Run `node scripts/export-sessions.mjs` before a commit that should include sessions. Never copy the raw files by hand: they contain private context from other projects.
- `.private-terms` (not committed) lists words to redact, one per line. The export stops if it is missing.

## Paxel

Run once, when the build is finished. It uploads data to Y Combinator, so only the author runs it, never an agent.

```bash
colima start
cd ~/code/Relaymark && curl -fsSL https://paxel.ycombinator.com/upload.sh | bash
```

Save the report for this project, not the overall profile, as `ai/paxel-report.pdf`.
