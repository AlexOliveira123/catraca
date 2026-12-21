import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "../config.js";
import { listEventsOnSale } from "../events/service.js";
import { toIsoLocal } from "../format.js";

/** Registrar com o prefixo /api/partner: a chave e os erros em JSON valem só nesse escopo. */
export function partnerApiRoutes(app: FastifyInstance, pool: Pool, config: Config): void {
  const expectedKey = sha256(config.partnerApiKey);

  // Em onRequest, antes da leitura do corpo: 401 vence qualquer outro erro.
  app.addHook("onRequest", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const key = request.headers["x-api-key"];
    if (typeof key !== "string" || !timingSafeEqual(sha256(key), expectedKey)) {
      return reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.setNotFoundHandler(async (_request, reply) => reply.code(404).send({ error: "not_found" }));

  // Aqui, erro 4xx só vem da leitura do corpo: JSON quebrado, vazio, grande ou de outro tipo.
  app.setErrorHandler(async (error: { statusCode?: number }, request, reply) => {
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(422).send({ error: "invalid_request" });
    }
    request.log.error(error);
    return reply.code(500).send({ error: "internal_error" });
  });

  app.get("/events", async () => {
    const events = await listEventsOnSale(pool);
    return events.map(({ id, name, startsAt, priceCents, availableSeats }) => ({
      id,
      name,
      startsAt: toIsoLocal(startsAt),
      priceCents,
      availableSeats,
    }));
  });
}

/** O hash iguala os tamanhos, exigência da comparação em tempo constante. */
function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
