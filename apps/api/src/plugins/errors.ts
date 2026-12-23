import type { FastifyError, FastifyInstance } from "fastify";

export function handleErrors(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({ error: `${request.method} ${request.url} does not exist.` }),
  );

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const statusCode = error.statusCode ?? 500;
    if (statusCode < 500) return reply.code(statusCode).send({ error: error.message });

    // The details can hold SQL or connection info, so they go to the log only.
    request.log.error(error);
    return reply.code(statusCode).send({ error: "Something went wrong on our side." });
  });
}
