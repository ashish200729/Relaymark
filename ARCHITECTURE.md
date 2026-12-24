# Architecture

Three programs and one database. The **web app** (Next.js) is what Riya uses, the **API** (Fastify) receives events, and the **worker** (Node.js) delivers them. Everything is stored in **PostgreSQL**, including the queue ([pg-boss](https://github.com/timgit/pg-boss)). I left out Redis on purpose: with the queue in the same database, an event and its jobs are saved together, or not at all.

## An event's path from arrival to delivery

```mermaid
flowchart TD
    S["Stripe, Shopify, GitHub, anything"] -->|"POST /in/:token"| A["API: find the source, check the signature on the untouched bytes"]
    A --> T[("One transaction: the event, a delivery for each destination, a job for each delivery")]
    T -->|"only after the commit"| OK["200 to the sender"]
    T --> W["Worker: save that a try begins, then send it"]
    W -->|"2xx within 10 s"| D["Delivered"]
    W -->|"anything else"| R["Save the answer and the next try, in one transaction"]
    R -->|"10 s, 30 s, 1 min, 5 min … every 2 h"| W
    R -->|"after 1 hour, 1 day or 3 days"| N["Needs you"]
    N -->|"Resend"| W
```

If anything fails before the commit, the sender gets an error and sends the event again.

## Data model

| Table | What a row is |
| --- | --- |
| `projects`, `sources`, `apps`, `routes` | What someone set up. A source is a service that sends, an app is a destination, and a route joins the two |
| `events` | One event, exactly as it arrived: bytes and headers |
| `deliveries` | One event on its way to one app: `pending`, `delivering`, `retrying`, `delivered` or `failed` |
| `delivery_attempts` | One try, and what came back |
| `incidents` | One outage of one app. Its numbers are counted from its deliveries, never stored |
| `replays`, `notifications` | A resend someone asked for, and what someone should know |

The `deliveries` table is the truth. A job in the queue only says "make the next try now". If jobs are lost, a check every 15 seconds makes new ones from the table.

## If the app crashes in the middle of a delivery

The try is saved before the request goes out, so there is always a trace. When a worker dies, its job runs out of time after 30 seconds and another worker gets it. That one sees a try that never ended, writes "Relaymark stopped before an answer came. The event may have arrived.", and plans the next try.

I tested this by killing the worker while 1,000 events came in, and cutting every database connection twice. All 1,000 arrived, and no app accepted one twice.

## Receiving the same event twice

**From a service to us:** the database allows each event ID once per source. A copy gets a 200 with `duplicate: true` and is not delivered again.

**From us to an app:** yes, it can happen. If an app accepts an event and the answer gets lost, we can't know, so we send it again. I prefer an event twice over an event never. Each delivery carries a `Relaymark-Delivery-Id` that is the same on every try. The developer should save that ID in the same transaction as the work, and answer 200 without doing anything when it is already there.

On our side, `deliveries.job_id` names the one job that may make the next try. A job that runs twice or too late sends nothing.

## Keeping one slow app from delaying the others

- Each destination has its own delivery and its own retries, so one failing app changes nothing for the rest.
- An app gets at most 4 requests at a time, or 2 when they are retries. The limit lives in the database, so it holds with several workers too.
- The worker sends 60 at a time. That is more than all the apps of one project can take up, so one project can't block another either.
- A request ends after 10 seconds.

With ten apps that never answer in time, a neighbour's events still arrived in about 70 ms.

## What breaks first at 100 times the traffic

On my laptop, 3,000 events in 10 seconds were all saved, and the last one was delivered 10 seconds after sending ended. The assignment's load is 100 in 10 seconds. At 100 times that, about 1,000 a second, this breaks in this order:

1. **Storage.** Events are kept forever, inside Postgres. I would move the bodies to object storage and delete old ones.
2. **The worker.** One worker falls behind at that rate. More can run next to it without code changes.
3. **Writes to Postgres.** Each event is several rows and a job. I would split the large tables by day, and only then think about a separate queue. That would cost the single transaction, so an outbox table would have to take its place.
4. **The overview.** It counts live, about 0.2 seconds for 50,000 deliveries in a day. I would keep running totals.
