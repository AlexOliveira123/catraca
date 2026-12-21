import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "../config.js";
import { listEventsOnSale } from "../events/service.js";
import { toIsoLocal } from "../format.js";
import { createSimulatedGateway } from "../gateway/simulated.js";
import { CARD_NUMBER, findTicket, purchaseTicket } from "../ticketing/service.js";
import { isEmail } from "../validation.js";

/** Registrar com o prefixo /api/partner: a chave e os erros em JSON valem só nesse escopo. */
export function partnerApiRoutes(app: FastifyInstance, pool: Pool, config: Config): void {
  const expectedKey = sha256(config.partnerApiKey);
  const gateway = createSimulatedGateway(config.gatewayDelayScale);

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

  // A ordem 422, 404, 409 sai do fluxo: o corpo aqui, o resto em purchaseTicket.
  app.post("/events/:id/purchases", async (request, reply) => {
    const purchase = parsePurchase(request.body);
    if (!purchase) return reply.code(422).send({ error: "invalid_request" });

    const result = await purchaseTicket(pool, gateway, {
      eventId: (request.params as { id: string }).id,
      buyer: { channel: "partner", email: purchase.buyerEmail },
      cardNumber: purchase.cardNumber,
    });
    if (!result.ok) {
      return reply.code(result.reason === "sold_out" ? 409 : 404).send({ error: result.reason });
    }
    const { id: ticketId, code, status } = result.ticket;
    return reply.code(202).send({ ticketId, code, status });
  });

  // Sem filtro de canal: o parceiro consulta também ingresso vendido na vitrine.
  app.get("/tickets/:id", async (request, reply) => {
    const ticket = await findTicket(pool, (request.params as { id: string }).id);
    if (!ticket) return reply.code(404).send({ error: "ticket_not_found" });
    const { id: ticketId, code, eventId, status, checkedIn } = ticket;
    return { ticketId, code, eventId, status, checkedIn };
  });
}

/** Sem trim nem conversão: o parceiro manda strings no formato do contrato, ou recebe 422. */
function parsePurchase(body: unknown): { buyerEmail: string; cardNumber: string } | null {
  const { buyerEmail, cardNumber } = (body ?? {}) as Record<string, unknown>;
  if (typeof buyerEmail !== "string" || !isEmail(buyerEmail)) return null;
  if (typeof cardNumber !== "string" || !CARD_NUMBER.test(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

/** O hash iguala os tamanhos, exigência da comparação em tempo constante. */
function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
