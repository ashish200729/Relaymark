import { DEFAULT_RETRY_HOURS, SOURCE_KINDS, TEST_APP_BEHAVIOURS, type Refusal, type TestResult } from "@relaymark/shared";
import { sql } from "drizzle-orm";
import { boolean, check, customType, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });
const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const workerHeartbeats = pgTable("worker_heartbeats", {
  name: text("name").primaryKey(),
  lastSeenAt: time("last_seen_at").notNull(),
});

// Better Auth owns the next four tables and checks that every column it knows is
// here, including some we do not use yet, such as those for signing in with
// GitHub. It lowercases emails before saving them.
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: time("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

// How someone signs in. For now that is always a password, stored as a hash.
export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("accounts_user_id_idx").on(table.userId),
    uniqueIndex("accounts_provider_account_idx").on(table.providerId, table.accountId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

// One row for each address or account that tried something recently.
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    resetsAt: time("resets_at").notNull(),
  },
  (table) => [index("rate_limits_resets_at_idx").on(table.resetsAt)],
);

// Everything someone sets up belongs to a project. Each person has one for now.
export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  // Once set, deleting every source or app does not send anyone back to setup.
  setupFinishedAt: time("setup_finished_at"),
  createdAt: time("created_at").notNull().defaultNow(),
});

// A service that sends us webhooks.
export const sources = pgTable(
  "sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: SOURCE_KINDS }).notNull(),
    // A custom source needs one. The others can do with the name of their kind.
    name: text("name"),
    // The private part of the address this service sends to.
    token: text("token").notNull().unique(),
    // Proves an event really came from the service. Encrypted by the API.
    secret: text("secret"),
    // When its first event arrived.
    connectedAt: time("connected_at"),
    // The last event that was refused, until one is accepted.
    lastRefusal: jsonb("last_refusal").$type<Refusal>(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [index("sources_project_id_idx").on(table.projectId)],
);

// Somewhere events are delivered. Without a URL, it is our own test app.
export const apps = pgTable(
  "apps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url"),
    isEnabled: boolean("is_enabled").notNull().default(true),
    // How long an event that fails is tried again before someone has to look.
    retryHours: integer("retry_hours").notNull().default(DEFAULT_RETRY_HOURS),
    // What our test app does with an event. Not used by an app with a URL.
    behaviour: text("behaviour", { enum: TEST_APP_BEHAVIOURS }).notNull().default("works"),
    // What came back the last time someone tried this address.
    lastTest: jsonb("last_test").$type<TestResult>(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [index("apps_project_id_idx").on(table.projectId)],
);

// Which apps get the events of which source. Both belong to the same project,
// which the queries check.
export const routes = pgTable(
  "routes",
  {
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    appId: uuid("app_id")
      .notNull()
      .references(() => apps.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.sourceId, table.appId] }), index("routes_app_id_idx").on(table.appId)],
);

// Every event we accepted, exactly as it arrived. It outlives its source, so it
// keeps what the source was called.
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").references(() => sources.id, { onDelete: "set null" }),
    sourceKind: text("source_kind", { enum: SOURCE_KINDS }).notNull(),
    sourceName: text("source_name"),
    // What the service calls it. The same one arriving twice is one event.
    externalId: text("external_id"),
    type: text("type").notNull(),
    summary: text("summary"),
    customer: text("customer"),
    reference: text("reference"),
    headers: jsonb("headers").$type<Record<string, string>>().notNull(),
    // Bytes, not text or JSON: a signature only matches the original.
    body: bytes("body").notNull(),
    // In milliseconds, like the times the web app compares.
    receivedAt: timestamp("received_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    // Events without an ID never clash, because Postgres sees each null as different.
    uniqueIndex("events_source_external_idx").on(table.sourceId, table.externalId),
    index("events_project_received_idx").on(table.projectId, table.receivedAt, table.id),
    index("events_project_reference_idx").on(table.projectId, table.reference),
  ],
);

// "delivering" is while a request is on its way, and "failed" is when Relaymark
// has given up.
export const DELIVERY_STATES = ["pending", "delivering", "retrying", "delivered", "failed"] as const;
// Still on its way.
export const OPEN_STATES = ["pending", "delivering", "retrying"] as const;

// One event on its way to one app. Saved together with the event, so an event
// can never be left without the deliveries it needs.
export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    appId: uuid("app_id").references(() => apps.id, { onDelete: "set null" }),
    appName: text("app_name").notNull(),
    state: text("state", { enum: DELIVERY_STATES }).notNull().default("pending"),
    // The one job in the queue that may make the next attempt. Any other job for
    // this delivery is an old one, and does nothing.
    jobId: uuid("job_id"),
    // How many attempts were started.
    attempts: integer("attempts").notNull().default(0),
    // The time to keep trying is counted from here.
    firstAttemptAt: time("first_attempt_at"),
    nextAttemptAt: time("next_attempt_at"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("deliveries_event_app_idx").on(table.eventId, table.appId),
    index("deliveries_app_id_idx").on(table.appId),
    // Small, because most deliveries are done.
    index("deliveries_open_idx")
      .on(table.appId)
      .where(sql.raw(`state in (${OPEN_STATES.map((state) => `'${state}'`).join(", ")})`)),
  ],
);

// Each time we tried to deliver. The worker saves it before the request, so a
// request is never made without a trace, and adds what came back after.
export const deliveryAttempts = pgTable(
  "delivery_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    deliveryId: uuid("delivery_id")
      .notNull()
      .references(() => deliveries.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    startedAt: time("started_at").notNull(),
    // Empty when the worker stopped before it could tell.
    durationMs: integer("duration_ms"),
    // Either what the app answered, or why there was no answer. Neither while the
    // request is on its way.
    responseStatus: integer("response_status"),
    responseBody: text("response_body"),
    error: text("error"),
  },
  (table) => [
    uniqueIndex("delivery_attempts_delivery_number_idx").on(table.deliveryId, table.number),
    check("delivery_attempts_outcome_check", sql`num_nonnulls(${table.responseStatus}, ${table.error}) <= 1`),
  ],
);
