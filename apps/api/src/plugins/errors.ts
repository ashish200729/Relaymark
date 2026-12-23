import type { ErrorResponse } from "@relaymark/shared";
import type { FastifyError, FastifyInstance, FastifyReply } from "fastify";
import { RequestError } from "../lib/request-error.ts";

function answer(reply: FastifyReply, { code, message, statusCode, retryAfterSeconds }: RequestError) {
  if (retryAfterSeconds !== undefined) reply.header("retry-after", retryAfterSeconds);
  const body: ErrorResponse = { error: { code, message, retryAfterSeconds } };
  return reply.code(statusCode).send(body);
}

// The only place that answers a failed request, so every failure looks the same
// and nothing private gets out. Routes and services just throw.
export function handleErrors(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) =>
    answer(reply, new RequestError("not-found", `${request.method} ${request.url} does not exist.`)),
  );

  app.setErrorHandler<FastifyError | RequestError>((error, request, reply) => {
    if (error instanceof RequestError) return answer(reply, error);

    // Fastify refuses bad input itself, such as broken JSON or a body that is too big.
    const { statusCode = 500, message } = error;
    if (statusCode < 500) return answer(reply, new RequestError("invalid-request", message, { statusCode }));

    // Anything else is our fault. The details go to the log only.
    request.log.error({ err: error }, "request failed");
    return answer(reply, new RequestError("server-error", "Something went wrong on our side."));
  });
}
