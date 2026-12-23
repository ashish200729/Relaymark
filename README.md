# Relaymark

## Setup

You need Node 24.12 or later, pnpm 12 and Docker.

```bash
pnpm install
pnpm dev
```

`pnpm dev` creates `.env.local`, starts Postgres, applies migrations, and runs the web app, API and worker together.

- Web: http://localhost:3000
- API: http://localhost:4000/status shows whether the database and worker are running

Ctrl+C stops the apps. Postgres keeps running; stop it with `docker compose stop`.

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs the tests. Needs Postgres, which `pnpm dev` starts |
| `pnpm lint`, `pnpm typecheck` | Check the code |
| `pnpm db:generate --name <change>` | Writes a migration after you edit `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Applies migrations |

In production, build the API and worker from the project root with `docker build -f apps/api/Dockerfile .` and `docker build -f apps/worker/Dockerfile .`. Apply migrations before starting a new version.

## Environment variables

| Name | Used by | Default |
| --- | --- | --- |
| `DATABASE_URL` | API, worker, migrations | none, required |
| `HOST` | API | `0.0.0.0` |
| `PORT` | API | `4000` |
| `LOG_LEVEL` | API, worker | `info` |

## Known problems
