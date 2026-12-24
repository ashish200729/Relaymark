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
  src/demo/        sample events
apps/worker/       delivers events to each app and retries failures
packages/db/       schema, migrations and every query; also the delivery queue (pg-boss, no Redis)
packages/sending/  what the API and the worker both need to send something to an app
packages/shared/   types and validation used by more than one app
tests/browser/     the whole product, used through real browsers
scripts/           seed data, load test, session export
ai/                sessions, PROMPTS.md and the Paxel report
```

Add a folder or package only when code needs it.

## Commands

`pnpm dev` runs everything. `pnpm demo` makes an account with events in it, and `pnpm load-test` checks that nothing is lost; both use the running product. Before saying work is done, run `pnpm lint`, `pnpm typecheck` and `pnpm test`. After a change to a page or to what it calls, also run `pnpm test:browser`.

- The API and worker run as TypeScript directly in Node, with no build step. Imports need the `.ts` extension, and enums are not allowed.
- After changing `packages/db/src/schema.ts`, run `pnpm db:generate --name <change>`. Never edit a migration that has been committed.
- `pnpm test:browser` builds the product and runs it on ports 3100 and 4100 with a database of its own, in Chrome, Firefox and Safari's engine. It can run next to `pnpm dev`. Find things by role and name, and use `person` to check what was really saved. An error in the console fails the test.
- The project's Postgres is on port 5433, so it does not clash with one already on 5432.

## Interface

`/components` shows every component with sample data, in development only. Check it before building something new, and add new components to it.

- Tailwind CSS and our own components only: no UI, icon or CSS library. Pop-ups use the browser's `<dialog>` and popover.
- Colours come from the tokens in `apps/web/app/globals.css`. Never write a hex value in a component.
- The interface is neutral. Only `attention` (needs you) and `waiting` (retrying) carry colour. "Delivered" stays grey so trouble stands out.
- `lib/theme.ts` owns the light and dark theme. Colours change through the tokens; use `dark:` only when a shape changes.
- Status is never shown by colour alone: it also has an icon and words.
- Instrument Sans for text. Geist Mono only for event names, IDs and raw data.
- Text needs at least 4.5:1 contrast in both themes.
- Movement answers a touch or explains a change; nothing moves for decoration. Use `ease-spring` for things that travel and `ease-out` for things that appear. It must still work with reduced motion on.
- Scrollbars are hidden everywhere by one rule in `globals.css`. A small box that scrolls inside a page, such as raw data, gets `scroll-fade` (`scroll-fade-x` for a row), so people can see there is more.
- A button in a form is `size="field"`, as tall as the inputs around it. `lg` is only for pages with large text, such as the home page.
- A button's `state` goes idle, busy, done. Show "done" only after the server confirms. The travelling dot is our only loading mark.
- `components/ui` knows nothing about webhooks. `components/events` does. `components/auth` is signing in, `components/setup` is setting up a project, `components/dashboard` is the signed-in app, with `overview`, `recovery` (sending again), `incidents`, `notifications` and `playground` beside it, and `components/landing` is the home page.
- The home page claims only what the product does, and its samples say they are samples. Its paintings are public domain, and the footer credits them.

## Signing in

- Better Auth runs in the API with email and password only. `apps/api/src/routes/auth.ts` lists the few endpoints that can be reached; add one only when a page needs it.
- The browser calls `/api/*` on the web app, and `apps/web/proxy.ts` passes it to the API. Never call the API from the browser directly.
- Pages with private data call `requireUser()` where they read it. `proxy.ts` redirects early, but is not the check that protects data.
- Better Auth checks its tables against the schema, so keep the columns it expects, even unused ones.

## Setting up a project

- After signing up, someone creates a project, picks its sources, connects them and adds an app. Setup asks for an "app", because at that point it is the one thing someone is connecting. The dashboard calls it a destination, because there can be several.
- `packages/shared/src/setup.ts` holds the rules both sides use: what each field accepts, the current step and which pages are open at it. The step is worked out from what is saved. Never store it.
- Finishing is the one thing that is stored: `projects.setup_finished_at`. After that setup stays closed, even with no source or destination left, and only `/api/sources` and `/api/destinations` change them.
- `proxy.ts` sends people to the right step before a page is drawn. The API refuses anything done out of order.
- Every change returns the whole setup, and `SetupProvider` keeps that answer apart from what is typed but not saved.
- Signing secrets are encrypted before they are saved, and never sent to the browser.
- Each setup page fits a laptop window without scrolling, with every source chosen. Check at 1280 by 720.
- Setup saves a secret but never waits for a first event. `isReady()` means a source can take events, and `isConnected` means one has arrived.
- Saving the app is the last step, and opens the dashboard. Moving between setup and the dashboard is always a full page load, because the router remembers old answers.

## Dashboard

- The dashboard layout holds the sidebar, and every page under it uses `DashboardPage` for its top bar. A new section also goes in `components/dashboard/sections.ts`, which the sidebar and the search both read.
- `lib/sidebar.ts` owns whether the sidebar is open and how wide it is. Both are set on `<html>` before the first paint, like the theme. Use the `closed:` variant for what changes when it is a strip of icons, and never move an icon.
- What scrolls in the dashboard is a `ScrollArea`, not the page itself, so Page Down, Space and the arrows reach it.
- The order of the sections and of the sources is kept in cookies, so the server draws them in that order.
- `useWorkspace()` holds the project, sources and destinations. Events come from the API with `useLive()`, which asks again every 5 seconds while the page can be seen, and keeps the last answer when a request fails.
- Nothing on the dashboard is made up. What the playground sends is marked `isSimulated` and shown with `SimulatedTag`, and it is counted like everything else.
- `NotificationsProvider` asks once for the notifications and the open counts, for the sidebar and every page. Do not add a second request for them.
- A number says whether it counts events or deliveries: an event with two destinations is two deliveries. What needs someone counts however old it is; "delivered" and the health of a destination are about the last 24 hours.
- `LiveEvents` is the list of events for a page about something else, such as an incident.
- A page opens with one plain sentence (`Intro`) that says what matters. An event is named in human words first ("Maya paid $84.00"), and by its type second.
- `RouteMark` draws an event's status: one line with a branch for each destination, and how a branch ends is how that delivery ended.
- The event list keeps its filters and the opened event in the address, so a link shows someone else the same thing.

## Sources and destinations

- A destination is a row in `apps`: a real address, or our test app when it has none. `routes` says which source goes to which destination.
- Every change returns all sources and destinations. The workspace sends changes one at a time, so a late answer cannot undo a newer one.
- A switch saves at once and goes back if saving fails (`useInstantSave`). A form keeps what was typed and says what went wrong (`useSubmit`).
- Disabling keeps the settings, the address and the connections. A disabled source refuses events. A disabled destination gets none, but its deliveries are saved and wait until it is enabled.
- To send anything to a person's address, use `sendEvent` from `packages/sending`. It connects only to public addresses, whether it is given a name or a number, follows no redirect, stops after 10 seconds and reads only the start of the answer.

## Receiving events

- `POST /in/:token` on the web app is passed to the API. `services/receiving.ts` finds the source, checks the signature on the untouched body, reads the event and saves it.
- Answer 200 only after the transaction has committed. The event, one delivery for each connected destination and the job for each delivery are saved in that one transaction (`packages/db/src/receiving.ts`).
- Receiving has connections of its own (`receivingDb`), so a slow page never keeps an event waiting. Large events take turns in `routes/receiving.ts`, still unread, and a parsed payload is dropped before the event is saved: several large ones at once would stop a small host.
- A project can store `MAX_PROJECT_BYTES`. `services/storage.ts` counts now and then, not for each event.
- The database stops duplicates, with a unique source and event ID. A repeat is answered 200 with `duplicate: true`.
- Anything that only describes an event must never stop it from being saved. The describing code is wrapped for that reason.
- `services/event-headers.ts` decides which headers are saved and which are shown. Headers with credentials are never saved, and signatures are never shown. The address of a source is a secret too, so the log hides it.
- Events and deliveries keep the names they had, and stay when their source or destination is deleted.
- A refusal that the owner can fix (wrong signature, unreadable, too big) is noted on the source, because the service that sent it often says nothing.
- To send a made-up event, use `makeSampleRequest()` from `apps/api/src/demo/sample-request.ts`. It signs it as the real service would.

## Delivering events

- The `deliveries` table is the truth, and a job in the queue (`packages/db/src/queue.ts`) only says "make the next attempt now". pg-boss never decides about retries: `packages/db/src/retries.ts` does.
- `deliveries.job_id` names the one job that may make the next attempt. Every change of a delivery happens in `packages/db/src/deliveries.ts`, with the row locked and the job checked, so a job that runs twice or too late sends nothing.
- A step and the job for the next step are saved in one transaction. Call `queue.open()` before the transaction starts, not inside it.
- An attempt is saved before the request and finished after it. One that was never finished belonged to a worker that stopped: it counts as a failure and is tried again.
- An answer is kept for 2 minutes while the database is away. A late yes counts until another attempt has started.
- The worker makes more attempts at the same time (`CONCURRENCY`) than the apps of one project can take up (`PER_APP`), so one project cannot hold up another. Keep it that way when you change either.
- `db.transaction` is our own in `client.ts`, because Drizzle loses a connection on which `begin` failed. Postgres ends a silent transaction after 5 seconds and a query after 10, in that order.
- We promise "at least once", never "exactly once". The ids in the headers stay the same for every attempt.
- `requeueStranded()` runs every 15 seconds and gives a job to every open delivery without one. A disabled destination holds its deliveries by giving up their jobs.
- The worker is `runWorker()`, so tests run it with their own database. A test that changes delivery should end by reading what the app really received.
- pg-boss is installed and updated by `pnpm db:migrate`. The API and the worker refuse to use an older version of its tables.
- In the interface, "pending" is called Waiting, "delivering" is Sending, "retrying" is Retrying and "failed" is Needs you. "On the way" is the first three together. Say "events" about one destination, and "deliveries" across several.
- Wherever something is retried, `NextTries` says when the next try is and until when Relaymark goes on.

## Sending again

- `restartDeliveries()` is the only way to send again: one update that takes only deliveries that failed or are retrying, at enabled destinations. The database checks the state while it changes them, so a second request finds nothing and one that arrived is never sent twice by accident.
- A replay keeps the delivery, its ID and its history, and starts the waits and the time to keep trying from the beginning (`earlier_attempts`, `first_attempt_at`).
- The request only marks the deliveries. A job on the `replay` queue gives them their jobs in parts, and the sweep does the same if that job is lost. Whoever gives a job checks again, once the row is locked, that there is none.
- What just arrived goes before what is tried again. A single resend goes first, because someone is watching.
- To resend from a page, use `ResendButton`. It asks, sends and shows the progress.

## Incidents

- `packages/db/src/outages.ts` groups failures while they are saved, by fixed rules that are written there. Only it writes incidents and notifications.
- The numbers of an incident are counted from its deliveries each time it is read, never stored. Only a delivery that arrived counts as recovered.
- Lock in this order: project, app, delivery, then the turn of the app (`takeTurns`).
- The first time an app accepts something while others still wait for more than a minute, all of them are tried at once. `hurried_at` makes that happen once for each incident, so an app that always refuses one event is not flooded with it. A job on the `replay` queue names a replay or an incident.
- There is one notification of each kind for an incident, however many events failed.
- `nameIncident()` names an incident. The words come from what the app answered.

## Playground

- It sends through `POST /in/:token` like any service, and its two apps answer over HTTP at `POST /test-app/:id` in the API. Never write its events or results into the database.
- Simulated sources (`isSimulated`) go only to apps without an address. The API refuses anything else, so nothing made up reaches a real app.
- `createSendToTestApp` may reach a private address, because we make that address ourselves. Never use it for one that a person typed.

## Errors

- Every failed API request is answered by `apps/api/src/plugins/errors.ts`, in the shape `packages/shared/src/errors.ts` describes. To refuse a request, throw a `RequestError`; never build an error reply in a route. Anything else that is thrown becomes a plain "server error", and its details go only to the log.
- In the browser, call the API with `sendRequest()` from `apps/web/lib/send-request.ts`. It returns what went wrong and never throws. Take the words from `explainFailure()`, and write new ones only when a page can say something more helpful.
- A page that cannot load its data throws, and `app/error.tsx` shows it with a way to try again.

## Rules

- A smaller product that works end to end beats a larger one that half works. Suggest cuts, and say why.
- Work only inside this folder. Sessions started elsewhere are missed by both the export and Paxel.
- `PRODUCT.md`, `ARCHITECTURE.md` and the notes in `ai/PROMPTS.md` speak for the author. They asked for a first draft; from then on their words win. Correct a fact when the code changes, and do not rewrite the rest unasked.
- Use made-up data only. Never commit secrets; they go in `.env.local`.
- Keep commits small and real. Never squash or rewrite history.

## AI sessions

- Never delete or tidy the originals in `~/.claude/projects` or `~/.codex/sessions`.
- Run `node scripts/export-sessions.mjs` before a commit that should include sessions. It leaves out images, because a screenshot can show a whole desktop. Never copy the raw files by hand: they contain private context from other projects.
- `.private-terms` (not committed) lists words to redact, one per line. The export stops if it is missing.

## Paxel

Run once, when the build is finished. It uploads data to Y Combinator, so only the author runs it, never an agent.

```bash
colima start
cd ~/code/Relaymark && curl -fsSL https://paxel.ycombinator.com/upload.sh | bash
```

Save the report for this project, not the overall profile, as `ai/paxel-report.pdf`.
