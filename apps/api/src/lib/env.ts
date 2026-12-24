import { parseEnv } from "@relaymark/shared";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // How many it may open at the same time, half of them for receiving events.
  DATABASE_CONNECTIONS: z.coerce.number().int().min(4).default(10),
  // Signs session cookies. Changing it signs everyone out.
  AUTH_SECRET: z.string().min(32),
  // Where people open the web app. Only this site may sign people in or out.
  WEB_URL: z.url({ protocol: /^https?$/ }),
  // Shared with the web app, so the API can tell its requests from anyone else's.
  WEB_SECRET: z.string().min(32),
  // Encrypts signing secrets. Changing it makes the saved ones unreadable.
  SECRETS_KEY: z.string().min(32),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export const loadEnv = () => parseEnv(envSchema, process.env);
