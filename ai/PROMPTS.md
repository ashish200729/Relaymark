# How I worked with AI

I directed and tested, and the AI wrote the code. I worked in phases: say what one phase must do, let it build, use the result myself, send back what was wrong, and only then push. The prompts below are pasted as I typed them, typos included. The full sessions are in [`sessions/`](sessions).

I also asked the AI to write the first draft of `README.md`, `PRODUCT.md`, `ARCHITECTURE.md` and this file, from my prompts, my decisions and the measurements in the sessions.

## The prompt that shaped the product or architecture most

24 December, before any event could be received. This is the start of it:

> Phase: Webhook Ingestion and Durable Event Storage
>
> The primary responsibility of this phase is to ensure that no accepted webhook event is lost, even if the receiving application or our delivery worker is offline.
>
> […]
> - Return a successful response only after the database transaction has committed.
>
> […]
> The event and its pending delivery records must be created within the same database transaction

It gave the project one promise that everything else has to keep. Later choices follow from it: the queue lives in the same Postgres so that a job is saved together with its event, and each try is saved before the request goes out. My prompt for the next phase asked for the same thing between the database and the queue: "Prevent jobs from being lost between database persistence and queue creation."

## A time the AI was wrong

It told me the setup pages were built and worked from sign-up to the dashboard. I opened them on my laptop, and the page that connects the services had to scroll:

> here we have. a scrooling right and this is not looks good we dont want this pls keep this as minimal and responsive and a proper fit right

After that fix I looked again, and the buttons were too big:

> the continue button and the save and check button looks out of size and it is too much bigger

I noticed because I used the page instead of reading the summary. I sent screenshots both times. It then became a rule in `AGENTS.md`: every setup page has to fit a 1280 by 720 window without scrolling, with every source chosen.

It was also wrong in ways I couldn't have seen by looking. During one test it blamed the queue library for slow deliveries and began to "fix" it. The real cause was its own test, which had used up all the database connections. It found that by comparing old and new code under the same load, and took the fix back out. This is why I kept asking for measurements and not only for "tests pass".

## A prompt that failed, and how I rewrote it

I asked for the dashboard like this:

> Now I need you to implement a very minimal, very premium, and super smooth premium left sidebar with all the required options on it and very minimal animations and all the things. We need to take care of the best user experience on it. Please deeply think about it and implement this as one of the best sidebars ever and make it responsive and perfect.

"Premium" and "all the required options" told it nothing. What came back looked like any other AI dashboard. Eleven minutes later I wrote:

> The UI is so bad. The left sidebar is not good and there are a lot of issues. We need a lot of sections out there, like:
> - Overview
> - Events
> - Sources
> - Destination
> - Incident
> - Playground settings or something that you can figure out and implement
>
> […] Whenever I click on the project selector, it looks much bigger and it does not maintain the size.

This one worked, because it named the sections and pointed at one thing that was broken. Those sections are still the sidebar today. From then on I wrote longer prompts, with what to build, what to leave out and how to check it.

## A decision I made against the AI's suggestion

It had set up GitHub Actions to run on every push. I turned that off:

> don't run the GitHub actions or the GitHub checks for now because we are doing very minor changes and the only UI changes are okay.

Everything runs on my laptop before a push instead: types, lint, the server tests and the browser tests in three engines. For one person working for two days that was faster. The cost is that nobody else sees a green check, and I would turn it back on as soon as a second person joins.

## Rules files, skills and agent setup

- **`AGENTS.md`** started with a few lines, because I asked for the minimum. A rule was added only after a decision or a mistake. It is the main reason the code stayed consistent.
- **Skills** I had set up before: a set for design, which holds my taste, and one for engineering work. They meant I didn't have to repeat the same rules in each prompt.
- **Four agents at once,** used twice. The first time they built resending, incidents, the playground and notifications. The main session wrote the shared tables first, then gave each agent its own copy of the project, its own database and its own ports, and merged the results. The second time, four agents only reviewed: security, reliability, the interface, and one who tried to break the product.
- **The reviews paid off.** They found a rare case where a resent event could arrive twice, and a way for one stranger to stop the API for everyone. Both are fixed.

## Tools and models

- Claude Code, inside T3 Code
- Claude Opus 5.6 for everything that was built or reviewed
- Claude Haiku 5.5, a few times, to read web pages
- Playwright, for tests in real browsers

## One thing in Paxel's report I disagree with

The [report](paxel-report.pdf) says that I should "write a plan before coding when the work spans several parts of the system", because it found no planned session to compare with. I did plan, but in the prompts. Each large phase began with a written brief: what to build, what to leave out, the statuses, the tests and what counts as done. Its own number points that way, with 483 words per prompt on average. Paxel looks for a separate planning step, and mine was part of the message.

It has a point about one thing. Those plans are only in the sessions. Next time I would save each one as a file next to the code, so that I can check the result against it.

It also asked me to check four possible secrets in the code. I did, and all of them are made-up values that only the tests use, such as `whsec_made_up`.
