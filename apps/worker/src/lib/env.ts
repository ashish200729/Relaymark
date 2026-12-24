import { parseEnv } from "@relaymark/shared";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // How many it may open at the same time. One listens for new jobs, and the rest
  // is shared by the queue and the deliveries.
  DATABASE_CONNECTIONS: z.coerce.number().int().min(4).default(10),
  // Opens the signing secrets that the API encrypted. Both need the same one.
  SECRETS_KEY: z.string().min(32),
  // Where the worker reaches the API. The test app, for people without a server, is there.
  API_URL: z.url({ protocol: /^https?$/ }),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export const loadEnv = () => parseEnv(envSchema, process.env);
