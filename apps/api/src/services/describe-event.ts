import type { SourceKind } from "@relaymark/shared";

// What an event means to someone who runs a shop. Everything here is optional: an
// event we have no words for is shown by its type.
export interface Description {
  summary: string | null;
  // Who it is about, as an email address or a name.
  customer: string | null;
  reference: string | null;
}

interface Words {
  summary?: string;
  customer?: string;
  reference?: string;
}

const MAX_LENGTH = 200;

// Looks something up by its path. The payload comes from outside, so any part of
// it can be missing or be something else.
class Data {
  readonly #value: unknown;

  constructor(value: unknown) {
    this.#value = value;
  }

  at(path: string): Data {
    let value = this.#value;
    for (const key of path.split(".")) {
      if (typeof value !== "object" || value === null || !Object.hasOwn(value, key)) return new Data(undefined);
      value = (value as Record<string, unknown>)[key];
    }
    return new Data(value);
  }

  get text(): string | undefined {
    const value = typeof this.#value === "number" ? String(this.#value) : this.#value;
    if (typeof value !== "string") return undefined;
    return value.replace(/[\p{Cc}\s]+/gu, " ").trim() || undefined;
  }

  get number(): number | undefined {
    const value = typeof this.#value === "string" && this.#value.trim() ? Number(this.#value) : this.#value;
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  }

  get isTrue(): boolean {
    return this.#value === true;
  }

  get length(): number | undefined {
    return Array.isArray(this.#value) ? this.#value.length : undefined;
  }

  // The first of these that has text.
  first(...paths: string[]): string | undefined {
    for (const path of paths) {
      const { text } = this.at(path);
      if (text) return text;
    }
  }
}

type Summaries = Record<string, () => string>;

// The name of an event comes from outside too, and may be one that every object
// already has, such as "toString".
const say = (summaries: Summaries, name: string) => (Object.hasOwn(summaries, name) ? summaries[name]?.() : undefined);

function formatMoney(amount: number, currency: string): string | undefined {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(amount);
  } catch {
    // Not a currency.
    return undefined;
  }
}

// Stripe counts in the smallest unit of a currency. For most that is a hundredth.
const WHOLE = new Set("BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF VND VUV XAF XOF XPF".split(" "));
const THOUSANDTHS = new Set("BHD JOD KWD OMR TND".split(" "));

function readStripeMoney(object: Data, paths: string[]): string | undefined {
  const currency = object.at("currency").text?.toUpperCase();
  const amount = paths.map((path) => object.at(path).number).find((each) => each !== undefined);
  if (!currency || amount === undefined) return undefined;
  return formatMoney(amount / (WHOLE.has(currency) ? 1 : THOUSANDTHS.has(currency) ? 1_000 : 100), currency);
}

function describeStripe(type: string, payload: Data): Words {
  const object = payload.at("data.object");
  const email = object.first("customer_details.email", "customer_email", "billing_details.email", "receipt_email", "email");
  const who = object.first("customer_details.name", "customer_name", "billing_details.name", "shipping.name", "name") ?? email ?? "Someone";
  const order = object.first("metadata.order", "metadata.order_number", "metadata.order_id");
  const about = { customer: email, reference: order && `Order #${order.replace(/^#/, "")}` };
  // Nothing at all when the amount is missing, so the sentence still reads well.
  const money = (before: string, ...paths: string[]) => {
    const amount = readStripeMoney(object, paths);
    return amount ? `${before}${amount}` : "";
  };

  const summaries: Summaries = {
    "checkout.session.completed": () =>
      object.at("payment_status").text === "unpaid" ? `${who} checked out, not paid yet` : `${who} paid${money(" ", "amount_total")}`,
    "checkout.session.expired": () => `${who} left without paying`,
    "payment_intent.succeeded": () => `A payment${money(" of ", "amount_received", "amount")} went through`,
    "payment_intent.payment_failed": () => `A payment${money(" of ", "amount")} failed`,
    "charge.succeeded": () => `${who} was charged${money(" ", "amount")}`,
    "charge.failed": () => `Charging ${who}${money(" ", "amount")} failed`,
    "charge.refunded": () => `${who} was refunded${money(" ", "amount_refunded", "amount")}`,
    "charge.dispute.created": () => `A payment${money(" of ", "amount")} is disputed`,
    "invoice.paid": () => `${who} paid an invoice${money(" of ", "amount_paid")}`,
    "invoice.payment_failed": () => `An invoice${money(" of ", "amount_due")} for ${who} was not paid`,
    "customer.created": () => `${who} is a new customer`,
    "customer.subscription.created": () => "A subscription started",
    "customer.subscription.deleted": () => "A subscription ended",
  };
  return { ...about, summary: say(summaries, type) };
}

function describeShopify(type: string, payload: Data): Words {
  const [resource] = type.split("/");
  const isOrder = resource === "orders";
  const name = isOrder || resource === "fulfillments" ? payload.at("name").text : undefined;
  // A parcel is called after its order: #1001.1 is the first one of #1001.
  const number = name?.replace(/^#/, "").replace(/\.\d+$/, "") ?? (isOrder ? payload.at("order_number").text : undefined);
  const order = number ? `Order #${number}` : "An order";
  const email = payload.first("email", "contact_email", "customer.email");
  const join = (path: string) => [payload.at(`${path}.first_name`).text, payload.at(`${path}.last_name`).text].filter(Boolean).join(" ");
  const who =
    join("customer") || payload.first("shipping_address.name", "destination.name") || join("destination") || email;
  const by = (word: string) => (who ? ` ${word} ${who}` : "");

  const total = payload.at("total_price").number;
  const money = total === undefined ? undefined : formatMoney(total, payload.at("currency").text ?? "");
  const summaries: Summaries = {
    "orders/create": () => `${order} placed${by("by")}`,
    "orders/paid": () => `${order} paid${money ? `, ${money}` : ""}`,
    "orders/updated": () => `${order} changed`,
    "orders/cancelled": () => `${order} cancelled`,
    "orders/fulfilled": () => `${order} shipped in full`,
    "fulfillments/create": () => `${order} shipped${by("to")}`,
    "refunds/create": () => "An order was refunded",
    "customers/create": () => `${[payload.at("first_name").text, payload.at("last_name").text].filter(Boolean).join(" ") || email || "Someone"} is a new customer`,
    "products/create": () => `${payload.at("title").text ?? "A product"} was added`,
    "products/update": () => `${payload.at("title").text ?? "A product"} changed`,
  };
  return { summary: say(summaries, type), customer: email, reference: number && `Order #${number}` };
}

const conclusions = new Map([
  ["success", "passed"],
  ["failure", "failed"],
  ["timed_out", "ran out of time"],
]);

function describeGitHub(type: string, payload: Data): Words {
  const [event = "", action = ""] = type.split(".");
  const did = action.replaceAll("_", " ");
  const describe = (noun: string, path: string, verb = did) => {
    const { text: number } = payload.at(`${path}.number`);
    const { text: title } = payload.at(`${path}.title`);
    return `${noun}${number ? ` #${number}` : ""} ${verb}${title ? `: ${title}` : ""}`;
  };

  const summaries: Summaries = {
    ping: () => "GitHub checked this address",
    push() {
      const branch = payload.at("ref").text?.replace(/^refs\/(heads|tags)\//, "") ?? "a branch";
      const commits = payload.at("commits").length ?? 0;
      if (commits === 0) return `${branch} was updated`;
      return `${commits === 1 ? "1 commit" : `${commits} commits`} pushed to ${branch}`;
    },
    pull_request: () => describe("Pull request", "pull_request", payload.at("pull_request.merged").isTrue ? "merged" : did),
    issues: () => describe("Issue", "issue"),
    issue_comment: () => describe("New comment on issue", "issue", ""),
    workflow_run() {
      const { text: conclusion = "" } = payload.at("workflow_run.conclusion");
      const { text: branch } = payload.at("workflow_run.head_branch");
      const name = payload.at("workflow_run.name").text ?? "A workflow";
      return `${name} ${conclusions.get(conclusion) ?? did}${branch ? ` on ${branch}` : ""}`;
    },
    deployment_status: () =>
      `Deployment to ${payload.at("deployment_status.environment").text ?? "production"}: ${payload.at("deployment_status.state").text ?? "changed"}`,
    release: () => `Release ${payload.first("release.name", "release.tag_name") ?? ""} ${did}`,
  };
  return { summary: say(summaries, event) };
}

const describers: Record<SourceKind, (type: string, payload: Data) => Words> = {
  stripe: describeStripe,
  shopify: describeShopify,
  github: describeGitHub,
  // Someone who writes their own events can say what they mean.
  custom: (_type, payload) => ({ summary: payload.at("summary").text }),
};

// An empty part of a sentence leaves two spaces behind.
const shorten = (text: string | undefined) => {
  const trimmed = text?.replace(/\s+/g, " ").replace(" :", ":").trim();
  if (!trimmed) return null;
  return trimmed.length > MAX_LENGTH ? `${trimmed.slice(0, MAX_LENGTH - 1)}…` : trimmed;
};

export function describeEvent(kind: SourceKind, type: string, payload: unknown): Description {
  const { summary, customer, reference } = describers[kind](type, new Data(payload));
  return { summary: shorten(summary), customer: shorten(customer), reference: shorten(reference) };
}
