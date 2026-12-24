# Relaymark

## Setup

You need Node 24.12 or later, pnpm 12 and Docker.

```bash
pnpm install
pnpm dev
```

`pnpm dev` creates `.env.local` with random secrets, starts Postgres, applies migrations, and runs the web app, API and worker together.

- Web: http://localhost:3000
- API: http://localhost:4000/status shows whether the database and worker are running

Ctrl+C stops the apps. Postgres keeps running; stop it with `docker compose stop`.

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs the tests. Needs Postgres, which `pnpm dev` starts |
| `pnpm test:browser` | Uses the product in Chrome, Firefox and Safari's engine. Needs Postgres, and `pnpm exec playwright install` once |
| `pnpm lint`, `pnpm typecheck` | Check the code |
| `pnpm db:generate --name <change>` | Writes a migration after you edit `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Applies migrations |

In production, build the API and worker from the project root with `docker build -f apps/api/Dockerfile .` and `docker build -f apps/worker/Dockerfile .`. Apply migrations before starting a new version.

## Environment variables

| Name | Used by | Default |
| --- | --- | --- |
| `DATABASE_URL` | API, worker, migrations | none, required |
| `WEB_URL` | API, web | none, required. The address people open. It must start with `https` in production, or session cookies are sent without encryption |
| `API_URL` | web | none, required. Where the web app reaches the API |
| `AUTH_SECRET` | API | none, required. Signs session cookies; changing it signs everyone out |
| `WEB_SECRET` | API, web | none, required. The same value in both, so the API trusts what the web app says about visitors |
| `SECRETS_KEY` | API | none, required. Encrypts the signing secrets people save; changing it makes the saved ones unreadable |
| `HOST` | API | `0.0.0.0` |
| `PORT` | API | `4000` |
| `LOG_LEVEL` | API, worker | `info` |

Make a secret with `openssl rand -base64 32`.

## Known problems

- Relaymark does not receive or deliver webhooks yet. The events on the dashboard are samples, and the pages say so. Resending them and the playground run only in the browser, and a reload starts them again.
- Sources and destinations are real, but the webhook address of a source does not take events yet, and checking a source during setup uses a sample. Both pages say so.
- How long to keep trying a destination is saved, but not used until events are delivered. "Send test" does send one real event to the destination.
- Relaymark cannot send email yet, so nobody can reset a forgotten password, and sign-up does not check that an email is real.
- For the same reason, the sign-up page says when an email already has an account.
