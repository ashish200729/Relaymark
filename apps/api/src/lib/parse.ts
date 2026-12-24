import { z } from "zod";
import { RequestError } from "./request-error.ts";

// Text that follows one of the rules both sides share.
export const text = (check: (value: string) => string | undefined) =>
  z
    .string()
    .trim()
    .superRefine((value, context) => {
      const message = check(value);
      if (message) context.addIssue({ code: "custom", message });
    });

// What someone looks for. Postgres cannot hold a null character.
export const searchText = z.string().trim().max(200).regex(/^[^\0]*$/);
export const moment = z.iso
  .datetime({ offset: true })
  .transform((at) => new Date(at))
  .refine((at) => at.getUTCFullYear() > 0, "Choose a later date.");

export function parse<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (!result.success) throw new RequestError("invalid-request", z.prettifyError(result.error));
  return result.data;
}
