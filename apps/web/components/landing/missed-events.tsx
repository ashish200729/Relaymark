import { retryDocs } from "./links";

// Each fact comes from the service's own documentation, checked December 2026.
const services: { name: keyof typeof retryDocs; rule: string; catch: string }[] = [
  {
    name: "Stripe",
    rule: "Keeps trying for up to three days",
    catch: "The wait grows after every failure.",
  },
  {
    name: "Shopify",
    rule: "Tries eight times in four hours",
    catch: "If it still fails, the subscription is removed.",
  },
  {
    name: "GitHub",
    rule: "Doesn’t try again",
    catch: "You find the failed ones and resend them yourself.",
  },
];

const row = "grid gap-x-8 gap-y-1 py-6 sm:py-7 md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)] md:items-baseline";

export function MissedEvents() {
  return (
    <section className="mx-auto w-full max-w-5xl scroll-mt-10 px-5 pt-20 pb-14 sm:pt-28 sm:pb-20" id="problem">
      <h2 className="reveal max-w-3xl text-3xl/[1.12] font-medium tracking-[-0.03em] sm:text-[2.75rem]/[1.1]">
        <span className="text-muted-foreground">When your app doesn’t answer,</span> each service does something different.
      </h2>
      <ul className="reveal mt-12 border-t sm:mt-16">
        {services.map((service) => (
          <li className={`${row} border-b`} key={service.name}>
            <h3 className="text-sm">
              <a
                className="touch-target rounded-sm text-muted-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-150 hover:text-foreground hover:decoration-foreground"
                href={retryDocs[service.name]}
                rel="noreferrer"
                target="_blank"
              >
                {service.name}
                <span className="sr-only"> documentation, opens in a new tab</span>
              </a>
            </h3>
            <p className="text-xl font-medium tracking-[-0.015em]">{service.rule}</p>
            <p className="text-soft-foreground">{service.catch}</p>
          </li>
        ))}
        <li className={row}>
          <h3 className="text-sm font-medium">With Relaymark</h3>
          <p className="text-xl font-medium tracking-[-0.015em]">All three behave the same</p>
          <p className="text-soft-foreground">Every event is saved first. Your apps get it when they answer.</p>
        </li>
      </ul>
    </section>
  );
}
