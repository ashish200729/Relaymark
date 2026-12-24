import { DEFAULT_RETRY_HOURS, SOURCE_KINDS, TEST_APP_BEHAVIOURS, type TestResult } from "@relaymark/shared";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });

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
