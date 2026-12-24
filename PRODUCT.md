# Product

## Riya's real problem

Her server was down for 20 minutes. That happens to everyone. The bad part is the next morning: a customer paid, the order never arrived, and she can't say what else is missing. She searches logs, and Stripe, Shopify and GitHub each behave differently when a delivery fails.

So the missing events are only half of it. The other half is not knowing. After an outage she asks three things: **what did I miss, who is affected, and is it fixed?** The most important thing Relaymark does is answer those without any searching, and in most cases the answer should be "it fixed itself".

That gave me an order of priorities:

1. An event we accepted is never lost.
2. Short outages repair themselves.
3. She only hears from us when it needs her, and then it takes one button.

## How people solve this today, and what I do differently

- **They rely on the sender.** [Stripe](https://docs.stripe.com/webhooks) tries again for up to three days. [Shopify](https://shopify.dev/docs/apps/build/webhooks/troubleshoot) tries eight times in four hours and then removes the subscription. [GitHub](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries) doesn't try again at all. Three services, three rules, three dashboards.
- **They build a queue themselves.** It works, but the retries, the screen and the resend button are never finished.
- **They use a gateway,** such as [Hookdeck](https://hookdeck.com/docs/retries) or [Svix Ingest](https://docs.svix.com/ingest). These are strong products, with retries and bulk resends. From their documentation, I think they are made for someone who runs an event pipeline: you set up connections, retry rules and issue triggers.

Riya has three engineers and no pipeline team. In Relaymark every service follows one rule, there is almost nothing to set up, and the main screens talk about outages and customers instead of requests.

## What I added, and what I rejected

**I added incident reports.** When a destination fails, everything that failed there becomes one incident. It shows how many events and customers were affected, how many arrived by themselves, how many she resent, what is still missing, and when the next try is. I chose it by picturing Riya with 142 failed events. A list of 142 rows is still her old morning. One page that says "138 arrived, 4 need you" is not.

An event that failed for good is never counted as recovered, even when that makes the number look worse.

I rejected:

- **AI analysis of incidents.** The grouping follows fixed rules, so the same failures always give the same report. She has to be able to trust it.
- **A message for each failed event.** An outage with 500 events is one notification, not 500.
- **Promising "exactly once".** Nobody can. We say "at least once" and give each delivery an ID that stays the same.
- **Email, teams, filters and transformations.** Useful later, but a smaller product that works was worth more.

## Look and feel

This is opened in a bad moment, so it should be calm: warm paper, dark ink, one typeface, and hardly any colour. Only two things have a colour. Red means it needs you, amber means we are still trying. "Delivered" stays grey on purpose, so trouble is the only thing that stands out. An event is named in human words first ("Maya paid $84.00") and by its type second. Each status is drawn as a line that arrives, waits or stops, so it also works without colour.

I sent the AI's first versions back several times:

- The first dashboard looked like every other AI dashboard. I rejected it and named the sections I wanted.
- The first buttons were plain and felt dead when pressed.
- The setup page scrolled on a laptop, and its buttons were too big.
- An incident said that events "will be tried again", but not when, or for how long. I noticed because I had to ask. Now that sentence is at the top.

## What comes next

1. **Dismiss an event** that an app will never accept. Today it stays open until the destination is deleted.
2. **Email or Slack** when something needs her, because she won't have the dashboard open at night.
3. **A signing secret for each destination,** so an app can check that an event came from us.
4. **A limit on how long events are kept.** Today each project has 100 MB.

I would know it worked if most incidents end without anyone opening Relaymark, if the last event arrives within minutes after an app is back, and if Riya stops hearing about missing orders from her customers.
