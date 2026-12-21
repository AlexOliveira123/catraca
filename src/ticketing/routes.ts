import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import type { Config } from "../config.js";
import { type EventOnSale, findEventOnSale } from "../events/service.js";
import { eventFacts } from "../events/storefront.js";
import { formatBrl, formatDate } from "../format.js";
import { createSimulatedGateway } from "../gateway/simulated.js";
import { type Html, html } from "../http/html.js";
import { errorList, sendNotFound, sendPage } from "../http/layout.js";
import { requireParticipant } from "../http/session.js";
import { field } from "../validation.js";
import { CARD_NUMBER, listMyTickets, purchaseTicket, TICKET_STATUS_LABEL } from "./service.js";

export function ticketingRoutes(app: FastifyInstance, pool: Pool, config: Config): void {
  const gateway = createSimulatedGateway(config.gatewayDelayScale);

  app.get("/eventos/:id", async (request, reply) => {
    const event = await findEventOnSale(pool, (request.params as { id: string }).id);
    if (!event) return sendNotFound(request, reply);
    return sendEventPage(request, reply, event);
  });

  app.post("/eventos/:id/comprar", { onRequest: requireParticipant }, async (request, reply) => {
    const eventId = (request.params as { id: string }).id;
    const { user } = request;
    const event = await findEventOnSale(pool, eventId);
    if (!user || !event) return sendNotFound(request, reply);

    const cardNumber = field(request.body, "cardNumber").replaceAll(" ", "");
    if (!CARD_NUMBER.test(cardNumber)) {
      const errors = ["O número do cartão precisa ter 16 dígitos."];
      return sendEventPage(request, reply, event, errors, 422);
    }

    const buyer = { channel: "storefront", userId: user.id, email: user.email } as const;
    const result = await purchaseTicket(pool, gateway, { eventId, buyer, cardNumber });
    if (result.ok) return reply.redirect("/meus-ingressos", 303);
    if (result.reason === "event_not_available") return sendNotFound(request, reply);
    // A vaga pode ter voltado depois da recusa; a resposta à tentativa continua sendo esgotado.
    return sendEventPage(request, reply, { ...event, availableSeats: 0 }, [], 409);
  });

  app.get("/meus-ingressos", { onRequest: requireParticipant }, async (request, reply) => {
    const tickets = await listMyTickets(pool, request.user?.id ?? "");
    return sendPage(
      request,
      reply,
      "Meus ingressos",
      html`<h1>Meus ingressos</h1>
        ${
          tickets.length > 0
            ? html`<table>
                <thead><tr><th>Evento</th><th>Início</th><th>Valor</th><th>Status</th><th>Código</th></tr></thead>
                <tbody>${tickets.map(
                  (ticket) => html`<tr>
                    <td>${ticket.eventName}</td>
                    <td>${formatDate(ticket.startsAt)}</td>
                    <td>${formatBrl(ticket.priceCents)}</td>
                    <td>${TICKET_STATUS_LABEL[ticket.status]}</td>
                    <td><code>${ticket.code}</code></td>
                  </tr>`,
                )}</tbody>
              </table>
              <p>O pagamento é confirmado em alguns segundos. Recarregue a página para ver o status novo.</p>`
            : html`<p>Você ainda não comprou ingressos.</p>`
        }`,
    );
  });
}

function sendEventPage(
  request: FastifyRequest,
  reply: FastifyReply,
  event: EventOnSale,
  errors: string[] = [],
  status = 200,
) {
  return sendPage(
    request,
    reply,
    event.name,
    html`<h1>${event.name}</h1>
      ${eventFacts(event)}
      ${errorList(errors)}
      ${purchaseSection(request, event)}`,
    status,
  );
}

function purchaseSection(request: FastifyRequest, event: EventOnSale): Html | null {
  if (event.availableSeats <= 0) return null;
  if (!request.user) {
    return html`<p><a href="/entrar?next=/eventos/${event.id}">Entre na sua conta</a> para comprar.</p>`;
  }
  if (request.user.role !== "participant") return null;
  return html`<section>
    <h2>Comprar ingresso</h2>
    <form method="post" action="/eventos/${event.id}/comprar">
      <label>Número do cartão <input name="cardNumber" inputmode="numeric" autocomplete="cc-number" placeholder="16 dígitos" required></label>
      <button>Comprar por ${formatBrl(event.priceCents)}</button>
    </form>
  </section>`;
}
