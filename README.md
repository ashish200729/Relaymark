# Relaymark

Relaymark stands between the services that send webhooks (Stripe, Shopify, GitHub, or anything else) and the apps that need them. It saves every event first, delivers it to each app, and keeps trying while an app is down. When something needs a person, it says what, why, and gives them one button.

It was built for a take-home assignment, [the missing events](BRIEF.md). Its first user is Riya, whose shop was down for 20 minutes and who has to find out what she missed.

| To read about | Open |
| --- | --- |
| The problem, the choices and what was left out | [PRODUCT.md](PRODUCT.md) |
| How an event travels, and what happens when things break | [ARCHITECTURE.md](ARCHITECTURE.md) |
| How AI was used | [ai/PROMPTS.md](ai/PROMPTS.md) and [ai/sessions](ai/sessions) |
| The rules the code follows | [AGENTS.md](AGENTS.md) |

## Try it in two minutes

1. Start it as described in [Setup](#setup), open http://localhost:3000 and create an account. Choose the test app in the last step, so you need no server.
2. Open **Playground** and press **One app goes down**. Ten payments come in. One app gets them all, and the other gets none.
3. Open **Incidents** to see the outage as one report.
4. Go back to the playground and press **Bring it back**. The missing events arrive by themselves.

## Setup

You need Node 24.12 or later, pnpm 12 and Docker.

```bash
pnpm install
pnpm dev
```

`pnpm dev` creates `.env.local` with random secrets, starts Postgres, applies migrations, and runs the web app, API and worker together.

- Web: http://localhost:3000
- API: http://localhost:4000/status shows whether the database and worker are running

The playground sends made-up events through the real addresses, queue and worker, to two test apps that can work, fail, be slow or go offline.

To look around with an account that already has events, keep `pnpm dev` running and run `pnpm demo`. It prints an email, a password and a webhook address for each source.

Ctrl+C stops the apps. Postgres keeps running; stop it with `docker compose stop`.

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs the tests. Needs Postgres, which `pnpm dev` starts |
| `pnpm test:browser` | Uses the product in Chrome, Firefox and Safari's engine. Needs Postgres, and `pnpm exec playwright install` once |
| `pnpm demo` | Makes a new account with four sources and 40 signed sample events. One of its two apps is offline, so you can watch it recover. Relaymark must be running |
| `pnpm load-test` | Sends 100 events in 10 seconds, some of them twice, and checks that each one was saved and delivered. Relaymark must be running |
| `pnpm lint`, `pnpm typecheck` | Check the code |
| `pnpm db:generate --name <change>` | Writes a migration after you edit `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Applies migrations, and creates or updates the queue |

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
| 400, 413 | Not JSON, JSON with more than 200,000 parts, or larger than 10 MB |
| 401 | The signature does not match, or is more than 5 minutes old (Stripe) |
| 403 | The source is disabled, or has no signing secret yet |
| 404 | No source has this address |
| 500, 503 | Not saved. Send it again. 503 also when too many large events arrive at once |
| 507 | Not saved. The project has used its 100 MB |

## Receiving events from Relaymark

Relaymark sends each event to your app with `POST`: the same bytes and headers the service sent, so you can check its signature as usual. Stripe's signature is made again for each try, because it is only good for 5 minutes. It adds:

| Header | Meaning |
| --- | --- |
| `Relaymark-Event-Id` | The event. The same for every try and every destination |
| `Relaymark-Delivery-Id` | This event on its way to this destination. The same for every try |
| `Relaymark-Attempt` | Which try this is, from 1 |

Answer with any 2xx within 10 seconds to accept it. Anything else, a redirect too, is tried again after 10 seconds, 30 seconds, 1 minute, 5 minutes, 15 minutes, 30 minutes, 1 hour, and then every 2 hours. From the fifth wait on, each is up to 20% shorter or longer. A longer `Retry-After` is respected, up to 2 hours. This goes on for as long as the destination is set to: 1 hour, 1 day or 3 days from the first try, which is about 8, 20 or 44 tries. After that the event needs you. Sending it again starts from the beginning.

When your app accepts an event again and others still have more than a minute to wait, all of them are tried at once, two at a time. This happens once for each outage. Events that arrive while a destination is disabled are kept, and sent once you enable it.

**An event can arrive more than once, and not always in order.** That happens when your app accepted it but the answer got lost. Remember each `Relaymark-Delivery-Id` you handled, and ignore one you have seen.

## Environment variables

| Name | Used by | Default |
| --- | --- | --- |
| `DATABASE_URL` | API, worker, migrations | none, required. The direct address, not a transaction pooler |
| `DATABASE_CONNECTIONS` | API, worker | `10`, at least `4`. The most database connections each may open. During a deploy the old and new versions both count, so use `5` if your database allows 20 |
| `WEB_URL` | API, web | none, required. The address people open. It must start with `https` in production, or session cookies are sent without encryption |
| `API_URL` | web, worker | none, required. Where they reach the API. The worker sends to the test apps there; use a private address if your host has one |
| `AUTH_SECRET` | API | none, required. Signs session cookies; changing it signs everyone out |
| `WEB_SECRET` | API, web | none, required. The same value in both, so the API trusts what the web app says about visitors |
| `SECRETS_KEY` | API, worker | none, required. The same value in both. Encrypts the signing secrets people save; changing it makes the saved ones unreadable |
| `HOST` | API | `0.0.0.0` |
| `PORT` | API | `4000` |
| `LOG_LEVEL` | API, worker | `info` |

Make a secret with `openssl rand -base64 32`.

## Assumptions

- One person has one project. Teams and roles are left out, as the assignment allows.
- An app counts as having an event only when it answers with 2xx within 10 seconds.
- An event twice is better than an event never, so delivery is "at least once".
- Everything in the demo, the playground and the tests is made up.

## Known problems

- An event that an app will never accept keeps its incident open, and counts under "Needs you", until its destination is deleted. It cannot be dismissed yet.
- Notifications show in the dashboard only.
- "Offline" in the playground cuts the connection. With a proxy between the worker and the API, it can show as an answer from the proxy, such as 502.
- An event is lost if Relaymark is down for longer than its sender keeps trying. Stripe and Shopify try again by themselves; GitHub does not, and has a "Redeliver" button.
- A custom source has no signature, so anyone who knows its address can send it events. It recognises a repeated event only by a `webhook-id` or `idempotency-key` header.
- Events are kept forever. There is no clean-up yet, so each project can store 100 MB. After that its events are refused, and the source says why.
- Events of a deleted Stripe source can no longer be signed, so an app that checks the signature refuses them.
- The content security policy still allows inline scripts, because pages that are built in advance cannot carry a one-time code.
- An app cannot check that an event from a custom source came from Relaymark. Destinations have no signing secret of their own yet.
- Relaymark cannot send email yet, so nobody can reset a forgotten password, and sign-up does not check that an email is real.
- For the same reason, the sign-up page says when an email already has an account.
- The checks in `.github/workflows` are not run on each push at the moment. Run the commands above instead.
