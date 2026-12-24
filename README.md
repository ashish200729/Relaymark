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

To look around with an account that already has events, keep `pnpm dev` running and run `pnpm demo`. It prints an email, a password and a webhook address for each source.

Ctrl+C stops the apps. Postgres keeps running; stop it with `docker compose stop`.

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs the tests. Needs Postgres, which `pnpm dev` starts |
| `pnpm test:browser` | Uses the product in Chrome, Firefox and Safari's engine. Needs Postgres, and `pnpm exec playwright install` once |
| `pnpm demo` | Makes a new account with four sources and 40 signed sample events. Relaymark must be running |
| `pnpm load-test` | Sends 100 events in 10 seconds, some of them twice, and checks that each one was saved. Relaymark must be running |
| `pnpm lint`, `pnpm typecheck` | Check the code |
| `pnpm db:generate --name <change>` | Writes a migration after you edit `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Applies migrations |

In production, build the API and worker from the project root with `docker build -f apps/api/Dockerfile .` and `docker build -f apps/worker/Dockerfile .`. Apply migrations before starting a new version.

## Sending events to a source

Each source has its own address, such as `http://localhost:3000/in/<token>`. Send it JSON with `POST`. A custom source needs no signature:

```bash
curl -X POST http://localhost:3000/in/<token> \
  -H "content-type: application/json" -H "webhook-id: any-id-of-yours" \
  -d '{"type":"stock.changed","sku":"MUG-1","left":3}'
```

Stripe, Shopify and GitHub cannot reach `localhost`. Until Relaymark is hosted, use a tunnel to port 3000, or `stripe listen --forward-to <address>` and save the secret it prints.

| Answer | Meaning |
| --- | --- |
| 200 | Saved. `duplicate` is true when we already had it |
| 400, 413 | Not JSON, or larger than 10 MB |
| 401 | The signature does not match, or is more than 5 minutes old (Stripe) |
| 403 | The source is disabled, or has no signing secret yet |
| 404 | No source has this address |
| 500, 503 | Not saved. Send it again |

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

- Relaymark receives and saves events, but does not deliver them yet. Each one waits for its destinations.
- Incidents and the playground show samples, and say so. Nothing on them is sent.
- An event is lost if Relaymark is down for longer than its sender keeps trying. Stripe and Shopify try again by themselves; GitHub does not, and has a "Redeliver" button.
- A custom source has no signature, so anyone who knows its address can send it events. It recognises a repeated event only by a `webhook-id` or `idempotency-key` header.
- Events are kept forever. There is no clean-up yet.
- How long to keep trying a destination is saved, but not used until events are delivered. "Send test" does send one real event to the destination.
- Relaymark cannot send email yet, so nobody can reset a forgotten password, and sign-up does not check that an email is real.
- For the same reason, the sign-up page says when an email already has an account.
