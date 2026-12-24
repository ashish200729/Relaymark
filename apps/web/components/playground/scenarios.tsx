import type { Destination, PlaygroundRequest, TestAppBehaviour } from "@relaymark/shared";
import { Icon, RelayDot, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { formatCount, formatNames } from "@/lib/format";

// Something to do with the test apps, in one press.
export interface Run {
  id: string;
  behaviours?: { app: Destination; behaviour: TestAppBehaviour }[];
  request?: PlaygroundRequest;
  // What to watch, once it is done.
  explain: (sent: number) => string;
}

interface Scenario extends Run {
  title: string;
  note: string;
  icon: IconName;
  // Why there is nothing to do.
  isIdle?: boolean;
}

const AMOUNT = 10;

// Relaymark has given up on some of what is missing, so waiting does not bring it back.
function makeScenarios(first: Destination, others: Destination[], isBroken: boolean, hasGivenUp: boolean): Scenario[] {
  const all = [first, ...others];
  const rest = formatNames(others.map(({ name }) => name), "test app");
  const set = (behaviour: TestAppBehaviour) => [
    { app: first, behaviour },
    ...others.map((app) => ({ app, behaviour: "works" as const })),
  ];
  return [
    {
      id: "works",
      title: "Everything works",
      note: `${AMOUNT} payments go to ${all.length === 2 ? "both" : "all"} apps.`,
      icon: "check",
      behaviours: set("works"),
      request: { event: "payment", count: AMOUNT },
      explain: (sent) => `${formatCount(sent, "payment")} sent. Each app should have them within a few seconds.`,
    },
    {
      id: "down",
      title: "One app goes down",
      note: `${first.name} goes offline, then ${AMOUNT} payments come in.`,
      icon: "alert",
      behaviours: set("offline"),
      request: { event: "payment", count: AMOUNT },
      explain: (sent) =>
        `${first.name} is offline, and ${formatCount(sent, "payment")} came in. Relaymark keeps them and tries again by itself.${rest && ` ${rest} did not notice.`} Bring it back when you have seen enough.`,
    },
    {
      id: "back",
      title: "Bring it back",
      note: !isBroken
        ? "Nothing is down right now."
        : `Every app works again. Then what it missed ${hasGivenUp ? "can be sent again" : "arrives by itself"}.`,
      icon: "retry",
      behaviours: set("works"),
      isIdle: !isBroken,
      explain: () =>
        hasGivenUp
          ? "Every app works again. Relaymark had stopped trying for some events, so send those again below."
          : "Every app works again. Just wait: what is missing arrives with its next try.",
    },
    {
      id: "slow",
      title: "A slow app",
      note: `${first.name} takes too long to answer ${AMOUNT} orders.`,
      icon: "clock",
      behaviours: set("slow"),
      request: { event: "order", count: AMOUNT },
      explain: (sent) =>
        `${formatCount(sent, "order")} sent. ${first.name} needs 15 seconds and Relaymark waits 10, so each try fails.${rest && ` ${rest} did not have to wait for it.`}`,
    },
  ];
}

interface ScenariosProps {
  apps: Destination[];
  runningId: string | undefined;
  hasGivenUp: boolean;
  onRun: (run: Run) => void;
}

export function Scenarios({ apps, runningId, hasGivenUp, onRun }: ScenariosProps) {
  const [first, ...others] = apps;
  if (!first) return null;
  const isBroken = apps.some(({ behaviour }) => behaviour !== "works");
  return (
    <ul aria-label="Things to try" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {makeScenarios(first, others, isBroken, hasGivenUp).map((scenario) => {
        const { id, title, note, icon, isIdle = false } = scenario;
        const isRunning = id === runningId;
        return (
          <li key={id}>
            <button
              aria-busy={isRunning || undefined}
              className={cx(
                "flex size-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition duration-300 ease-spring",
                isIdle ? "border-dashed" : "cursor-pointer hover:border-control active:scale-[0.985] active:duration-75",
              )}
              disabled={isIdle}
              onClick={() => runningId === undefined && onRun(scenario)}
              type="button"
            >
              <span className={cx("mt-0.5 shrink-0", isIdle ? "text-muted-foreground" : "text-soft-foreground")}>
                {isRunning ? <RelayDot /> : <Icon name={icon} />}
              </span>
              <span className="min-w-0">
                <span className={cx("block text-sm font-medium", isIdle && "text-muted-foreground")}>{title}</span>
                <span className="block text-ui text-pretty text-muted-foreground">{note}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
