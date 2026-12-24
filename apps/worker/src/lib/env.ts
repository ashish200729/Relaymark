import { parseEnv } from "@relaymark/shared";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Opens the signing secrets that the API encrypted. Both need the same one.
  SECRETS_KEY: z.string().min(32),
  // Where the worker reaches the API. The test app, for people without a server, is there.
  API_URL: z.url({ protocol: /^https?$/ }),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export const loadEnv = () => parseEnv(envSchema, process.env);
