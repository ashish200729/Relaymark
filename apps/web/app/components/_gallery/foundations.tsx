import { Example, Section } from "./section";

const neutrals = [
  { name: "Background", className: "bg-background" },
  { name: "Card", className: "bg-card" },
  { name: "Muted", className: "bg-muted" },
  { name: "Border", className: "bg-border" },
  { name: "Quiet text", className: "bg-muted-foreground" },
  { name: "Text and buttons", className: "bg-foreground" },
];

const signals = [
  { name: "Needs you", use: "It could not fix itself", className: "bg-attention" },
  { name: "Retrying", use: "It is still being handled", className: "bg-waiting" },
];

export function Foundations() {
  return (
    <>
      <Section id="colour" title="Colour">
        <Example title="Neutrals" note="Everything on the screen, most of the time.">
          <ul className="grid grid-cols-2 overflow-hidden rounded-xl border sm:grid-cols-3 lg:grid-cols-6">
            {neutrals.map(({ name, className }) => (
              <li className="bg-card" key={name}>
                <div className={`h-20 border-b ${className}`} />
                <p className="px-3 py-2.5 text-ui">{name}</p>
              </li>
            ))}
          </ul>
        </Example>
        <Example
          title="Signals"
          note="The only two colours. Delivered events have none, so trouble is easy to spot in a list of hundreds."
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {signals.map(({ name, use, className }) => (
              <li className="flex items-center gap-3.5 rounded-xl border bg-card p-3" key={name}>
                <span className={`size-11 rounded-lg ${className}`} />
                <span className="text-sm">
                  <span className="block font-medium">{name}</span>
                  <span className="block text-ui text-muted-foreground">{use}</span>
                </span>
              </li>
            ))}
          </ul>
        </Example>
      </Section>
      <Section id="type" title="Type">
        <Example title="Instrument Sans" note="For everything people read.">
          <div className="flex flex-col gap-4">
            <p className="text-4xl font-medium tracking-[-0.03em] text-balance">14 events need you</p>
            <p className="text-lg font-medium tracking-tight">Orders stopped answering at 02:14</p>
            <p className="max-w-[60ch] text-sm text-soft-foreground">
              Relaymark saved every event and kept trying for 36 minutes. Resend them once Orders is back.
            </p>
            <p className="text-ui text-muted-foreground tabular-nums">Received 22 Dec, 02:14:07</p>
          </div>
        </Example>
        <Example title="Geist Mono" note="Only for event names, IDs and raw data.">
          <p className="font-mono text-ui wrap-anywhere">checkout.session.completed evt_1QYb2nLkdIwHu7ix4c0mVt9e</p>
        </Example>
      </Section>
    </>
  );
}
