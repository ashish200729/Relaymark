import { parseEnv } from "@relaymark/shared";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export const loadEnv = () => parseEnv(envSchema, process.env);
